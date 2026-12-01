import { dateViewKey } from "../derive/state";
import { tryPromoteExactMatch } from "../promotion/promote";
import { skeletonMirror } from "../selection/SelectionFlow";
import type { CompletedParamState, SuggestionOption } from "../shared-types";
import type { Store } from "../state";
import type { CoreState } from "../types";
import { buildQuery } from "../utils/buildQuery";
import { removeChipSpan } from "../utils/chipSpan";
import { indexOfParamText } from "../utils/locateParamText";
import { type ChipOrigin, optionPosition } from "../utils/telemetry";
import { reanswerNaming } from "../utils/traditionalAutocompleteSuggestion";

export interface ReEditDeps {
  store: Store<CoreState>;
  scheduleSetCursor: (offset: number) => void;
  /** The caret after a picked option: leaves the field unfocused where a pick must not raise the keyboard. */
  schedulePickCursor: (offset: number) => void;
  fireTelemetry: (type: "pill" | "option", data: Record<string, unknown>) => void;
  startSelectionAnimationTimer: () => void;
  /** Immediate, undebounced fetch for the current text + params. See `selectOption`. */
  fetchNow: () => void;
}

// Re-edit lifecycle: enter / exit / atomic replace / caret tracking / select / promote-back-to-bold.
export class ReEditManager {
  constructor(private deps: ReEditDeps) {}

  // Caller highlights the param via Selection API; this just sets the state snapshot.
  // Returns the id of the param the edit is open on (a multi_select chip opens
  // on its first value, whichever was named), or null when none opened.
  start(paramId: string): string | null {
    const state = this.deps.store.get();
    const tapped = state.completedParams.find((p) => p.id === paramId);
    if (!tapped) return null;
    // A multi_select answer is one chip over several params (one per value,
    // sharing `group`). Any of them names the chip; the edit is held on the
    // first, which is the id the chip renders under, and spans them all.
    const members = tapped.group
      ? state.completedParams.filter((p) => p.group === tapped.group)
      : [tapped];
    const param = members[0];
    if (state.editingParam?.id === param.id) return param.id;
    // Find the chip's position in text (same approach as deriveSegments).
    let pos = 0;
    let anchor = -1;
    let tail = -1;
    for (const p of state.completedParams) {
      const idx = indexOfParamText(state.text, p.text, pos);
      if (idx === -1) continue;
      pos = idx + p.text.length;
      if (!members.includes(p)) continue;
      if (anchor < 0) anchor = idx;
      tail = pos;
      if (p === members[members.length - 1]) break;
    }
    if (anchor < 0) return null;
    this.deps.store.set({
      editingParam: param,
      editingAnchor: anchor,
      editingTail: tail,
      caretOffset: tail,
      activeDropdownIndex: -1,
      // The checkbox list reopens with the chip's values ticked, in the order
      // they were picked. Keyed like every other draft, so leaving the edit
      // drops it.
      ...(tapped.group
        ? {
            multiSelectDraft: {
              key: dateViewKey({
                ...state,
                editingParam: param,
                editingAnchor: anchor,
                editingIdentified: null,
              }),
              picked: members.map(
                (member) =>
                  param.options.find(
                    (option) => option.text.toLowerCase() === member.text.toLowerCase(),
                  )?.text ?? member.text,
              ),
            },
          }
        : {}),
      // Entering a re-edit ends any date pick that was open, the mirror of the
      // `editingParam: null` that starting a pick does. Both set at once is not
      // merely untidy: the derive layer lets an identified pick outrank
      // `editingParam`, so the panel would keep showing the old span's calendar
      // over the param just tapped — and `selectOption` routes an identified
      // pick first, so committing from it would splice text at the PREVIOUS
      // span's offsets and corrupt a part of the query the user never touched.
      editingIdentified: null,
    });
    return param.id;
  }

  /** Clear re-edit state. Selection collapsing is a DOM concern handled by the caller. */
  exit(): void {
    const state = this.deps.store.get();
    if (!state.editingParam) return;
    this.deps.store.set({
      editingParam: null,
      editingAnchor: null,
      editingTail: null,
      activeDropdownIndex: -1,
    });
  }

  // Atomic swap of `text[anchor..tail]` while the bold is still in completedParams; returns true if applied (caller preventDefaults).
  replaceRange(replacement: string): boolean {
    const state = this.deps.store.get();
    const editing = state.editingParam;
    const anchor = state.editingAnchor;
    const tail = state.editingTail;
    if (!editing || anchor == null || tail == null) return false;
    // Only intercept while the param's strong is still in the DOM (i.e. it
    // hasn't already been replaced by an earlier keystroke).
    if (!state.completedParams.some((p) => p.id === editing.id)) return false;
    // An empty replacement is a delete of the whole selected chip — the other
    // route to the same outcome as Backspace at the chip's trailing edge, so it
    // drops the stranded separating space the same way (see `removeChipSpan`
    // for why a lone " " is worse than cosmetic). A non-empty replacement keeps
    // the separator: the new text still needs it.
    const { text: newText } =
      replacement === ""
        ? removeChipSpan(state.text, anchor, tail)
        : { text: state.text.slice(0, anchor) + replacement + state.text.slice(tail) };
    const newTail = anchor + replacement.length;
    this.deps.store.set((s) => ({
      text: newText,
      // A multi_select chip goes whole: every value it joined, and its ticks.
      completedParams: s.completedParams.filter(
        (p) => p.id !== editing.id && (!editing.group || p.group !== editing.group),
      ),
      ...(editing.group && s.multiSelectDraft
        ? { multiSelectDraft: { ...s.multiSelectDraft, picked: [] } }
        : {}),
      editingTail: newTail,
      caretOffset: newTail,
      activeDropdownIndex: -1,
    }));
    this.deps.scheduleSetCursor(newTail);
    this.promoteIfExact();
    return true;
  }

  // Post-input: extends editingTail forward; exits if caret backspaced past anchor.
  caretAfterInput(offset: number | null): void {
    const state = this.deps.store.get();
    const patch: Partial<CoreState> = { caretOffset: offset };
    if (state.editingParam && state.editingAnchor != null && offset != null) {
      if (offset < state.editingAnchor) {
        patch.editingParam = null;
        patch.editingAnchor = null;
        patch.editingTail = null;
        patch.activeDropdownIndex = -1;
      } else if (state.editingTail != null) {
        patch.editingTail = Math.max(state.editingTail, offset);
      }
    }
    this.deps.store.set(patch);
    this.promoteIfExact();
  }

  // Caret moved by click/arrows (not typing): exits if outside [anchor, tail].
  caretMove(offset: number | null): void {
    const state = this.deps.store.get();
    if (
      state.editingParam &&
      state.editingAnchor != null &&
      state.editingTail != null &&
      offset != null &&
      (offset < state.editingAnchor || offset > state.editingTail)
    ) {
      this.deps.store.set({
        caretOffset: offset,
        editingParam: null,
        editingAnchor: null,
        editingTail: null,
        activeDropdownIndex: -1,
      });
      return;
    }
    this.deps.store.set({ caretOffset: offset });
  }

  // Select-option flow for re-edit: new param inherits the same cached suggestion metadata.
  selectOption(option: SuggestionOption): void {
    const state = this.deps.store.get();
    const editing = state.editingParam;
    const anchor = state.editingAnchor;
    const tail = state.editingTail;
    if (!editing || anchor == null || tail == null) return;
    const naming = reanswerNaming(editing, option);

    this.deps.fireTelemetry("option", {
      raw_query: buildQuery(state.text, state.completedParams).rawQuery,
      selected_option: option.text,
      other_options: editing.options.filter((o) => o.text !== option.text).map((o) => o.text),
      key: naming.suggestionParameter,
      position: optionPosition(editing.options, option.text),
      chip_origin: "tap" satisfies ChipOrigin,
    });

    const before = state.text.slice(0, anchor);
    const after = state.text.slice(tail);
    // Capitalize when replacing at the very start of the input — matches the
    // case-handling in the normal selectOption path for "first letter of the
    // input is uppercase".
    const optionText =
      anchor === 0 && option.text.length > 0
        ? option.text[0].toUpperCase() + option.text.slice(1)
        : option.text;
    // Preserve the trailing-space convention: a single space follows the
    // replaced text unless the next char already provides one.
    const needsTrailingSpace = after.length === 0 || after[0] !== " ";
    const replacement = needsTrailingSpace ? `${optionText} ` : optionText;
    const newText = before + replacement + after;
    // Caret goes to the END of the input, not just past the replacement.
    // Changing an answer immediately re-fetches the next suggestion (see
    // fetchNow below), and the dropdown only opens with the caret at the end
    // of the text — parked mid-text it would close the options box the user
    // is in the middle of using.
    const caretPos = newText.length;

    const newParam: CompletedParamState = {
      id: crypto.randomUUID(),
      placeholder: "",
      ...naming,
      text: optionText,
      value: option.value,
      kind: option.kind,
      options: editing.options,
      metadata: option.metadata,
      icon: option.icon,
      icon_svg: option.icon_svg,
      image_url: option.image_url,
    };
    const oldIdx = state.completedParams.findIndex((p) => p.id === editing.id);
    const params = state.completedParams.filter((p) => p.id !== editing.id);
    const insertAt = oldIdx >= 0 ? Math.min(oldIdx, params.length) : params.length;
    params.splice(insertAt, 0, newParam);

    this.deps.store.set({
      text: newText,
      completedParams: params,
      newParamId: newParam.id,
      filterBase: caretPos,
      editingParam: null,
      editingAnchor: null,
      editingTail: null,
      caretOffset: caretPos,
      activeDropdownIndex: -1,
      pillTapped: false,
      skipNextFetch: true,
      inSelectionAnimation: true,
      ...skeletonMirror(state),
    });
    this.deps.startSelectionAnimationTimer();
    // Park caret at the end of the input once the render microtask commits.
    this.deps.schedulePickCursor(caretPos);
    // Changing an answer is answering: everything the server suggested after
    // this param was conditioned on the value just replaced, so it goes back
    // for a fresh set on the same terms as a first-time selection. Fired here
    // rather than left to the scheduler for the same reason — `skipNextFetch`
    // above stands the debounced path down, and its raw-query length gate
    // can't be relied on for a swap that may not change the query's length at
    // all. Deliberately after the replacement is committed, never during the
    // pick: the re-edit dropdown shows this param's own cached options, and a
    // response arriving mid-interaction would swap them under the user.
    this.deps.fetchNow();
  }

  /**
   * Done on a re-opened multi_select chip: the chip's span becomes the newly
   * joined values, one param per value under a fresh group. `joined` is the
   * chip's text and holds each option's text in order.
   */
  selectMultiple(options: SuggestionOption[], joined: string): void {
    const state = this.deps.store.get();
    const editing = state.editingParam;
    const anchor = state.editingAnchor;
    const tail = state.editingTail;
    if (!editing || anchor == null || tail == null || options.length === 0) return;

    const rawQuery = buildQuery(state.text, state.completedParams).rawQuery;
    for (const option of options)
      this.deps.fireTelemetry("option", {
        raw_query: rawQuery,
        selected_option: option.text,
        other_options: editing.options.filter((o) => o.text !== option.text).map((o) => o.text),
        key: editing.suggestionParameter,
        position: optionPosition(editing.options, option.text),
        chip_origin: "tap" satisfies ChipOrigin,
      });

    const before = state.text.slice(0, anchor);
    const after = state.text.slice(tail);
    const chipText = anchor === 0 ? joined[0].toUpperCase() + joined.slice(1) : joined;
    const needsTrailingSpace = after.length === 0 || after[0] !== " ";
    const newText = before + chipText + (needsTrailingSpace ? " " : "") + after;
    // The end of the input, for the reason `selectOption` gives.
    const caretPos = newText.length;

    const group = crypto.randomUUID();
    let offset = 0;
    const members: CompletedParamState[] = options.map((option) => {
      const start = chipText.toLowerCase().indexOf(option.text.toLowerCase(), offset);
      offset = start + option.text.length;
      return {
        ...editing,
        id: crypto.randomUUID(),
        group,
        text: chipText.slice(start, offset),
        value: option.value,
        kind: option.kind,
        metadata: option.metadata,
        icon: option.icon,
        icon_svg: option.icon_svg,
        image_url: option.image_url,
      };
    });
    const replaced = (p: CompletedParamState) =>
      p.id === editing.id || (editing.group != null && p.group === editing.group);
    const oldIdx = state.completedParams.findIndex(replaced);
    const params = state.completedParams.filter((p) => !replaced(p));
    params.splice(oldIdx >= 0 ? Math.min(oldIdx, params.length) : params.length, 0, ...members);

    this.deps.store.set({
      text: newText,
      completedParams: params,
      newParamId: members[0].id,
      filterBase: caretPos,
      editingParam: null,
      editingAnchor: null,
      editingTail: null,
      multiSelectDraft: null,
      caretOffset: caretPos,
      activeDropdownIndex: -1,
      pillTapped: false,
      skipNextFetch: true,
      // The checkbox list fades out at once, as it does on a first answer.
      inSelectionAnimation: false,
      ...skeletonMirror(
        state,
        options.map((option) => option.text),
      ),
    });
    this.deps.schedulePickCursor(caretPos);
    // Changing an answer is answering — see `selectOption`.
    this.deps.fetchNow();
  }

  /**
   * Promote the typed replacement to a bold param when it exactly matches one
   * of the edited param's options. Runs after every edit keystroke, and again
   * when a consumer override answers for the re-edit — the user may have
   * finished typing the option before the answer arrived.
   */
  promoteIfExact(): void {
    const s = this.deps.store.get();
    if (!s.editingParam || s.editingAnchor == null || s.editingTail == null) return;
    // A checkbox list is answered with Done, never by typing a value out (the
    // same rule a fresh multi_select question follows).
    if (s.editingParam.group) return;
    const result = tryPromoteExactMatch({
      mode: "edit",
      text: s.text,
      completedParams: s.completedParams,
      editingParam: s.editingParam,
      editingAnchor: s.editingAnchor,
      editingTail: s.editingTail,
    });
    if (!result) return;
    this.deps.store.set(result.patch);
    this.deps.scheduleSetCursor(result.caretPos);
  }
}
