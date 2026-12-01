import type { LocationPlace, LocationView } from "../location/location";
import type { UIStrings } from "../utils/uiStrings";
import { reconcileList } from "./reconcileList";

const PIN_SVG =
  '<svg class="magicx-aia-location-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';

/** Marks the results container's non-row body, so it is only rebuilt when it changes. */
const BODY_ATTR = "data-aia-location-body";

function createRow(place: LocationPlace): HTMLElement {
  const row = document.createElement("div");
  row.className = "magicx-aia-location-row";
  row.setAttribute("data-aia-location-row", "");
  row.setAttribute("role", "option");
  const icon = document.createElement("span");
  icon.className = "magicx-aia-location-pin";
  icon.innerHTML = PIN_SVG;
  const text = document.createElement("span");
  text.className = "magicx-aia-location-text";
  const name = document.createElement("span");
  name.className = "magicx-aia-location-name";
  name.textContent = place.name;
  text.appendChild(name);
  if (place.secondary) {
    const secondary = document.createElement("span");
    secondary.className = "magicx-aia-location-secondary";
    secondary.textContent = place.secondary;
    text.appendChild(secondary);
  }
  row.append(icon, text);
  return row;
}

function buildBody(kind: string, strings: UIStrings): HTMLElement | null {
  if (kind === "loading") {
    const skeleton = document.createElement("div");
    skeleton.className = "magicx-aia-location-loading";
    skeleton.setAttribute("data-aia-location-loading", "");
    for (let i = 0; i < 3; i++) {
      skeleton.appendChild(document.createElement("span")).className =
        "magicx-aia-location-loading-bar";
    }
    return skeleton;
  }
  if (kind === "") return null;
  const note = document.createElement("div");
  note.className = "magicx-aia-location-note";
  note.setAttribute("data-aia-location-note", "");
  if (kind === "note-empty") {
    const empty = document.createElement("span");
    empty.className = "magicx-aia-location-empty";
    empty.textContent = strings.locationNoResults;
    note.appendChild(empty);
  }
  const hint = document.createElement("span");
  hint.textContent = strings.locationUseTyped;
  note.appendChild(hint);
  return note;
}

/**
 * Draws the location results into `results`: one row per place found, else
 * loading bars while a search with nothing to show is in flight, else a note
 * saying what Enter will do with the typed text.
 *
 * The dropdown re-renders on every store change, so this diffs rather than
 * rebuilds: rows are keyed (`reconcileList`) and only their highlight is
 * updated in place, and the non-row body is only rebuilt when what it says
 * changes. A row replaced between mousedown and mouseup would lose the tap.
 */
export function renderLocationRows(
  results: HTMLElement,
  view: LocationView,
  strings: UIStrings,
  rowId: (index: number) => string,
): void {
  const places = view.places;
  let bodyKind = "";
  if (places.length === 0) {
    if (view.status === "loading") bodyKind = "loading";
    else if (view.query.trim()) bodyKind = view.status === "done" ? "note-empty" : "note";
  }
  if (results.getAttribute(BODY_ATTR) !== bodyKind) {
    for (const child of Array.from(results.children)) {
      if (!child.hasAttribute("data-aia-location-row")) child.remove();
    }
    const body = buildBody(bodyKind, strings);
    if (body) results.appendChild(body);
    results.setAttribute(BODY_ATTR, bodyKind);
  }

  reconcileList(results, places, {
    // A provider can repeat an id; the index keeps every key unique.
    keyOf: (place, index) => `${index}:${place.id}`,
    create: (place) => createRow(place),
    update: (row, _place, index) => {
      const highlighted = index === view.highlighted;
      row.classList.toggle("magicx-aia-location-row--highlighted", highlighted);
      row.setAttribute("aria-selected", String(highlighted));
      row.setAttribute("data-aia-index", String(index));
      row.id = rowId(index);
    },
  });
}
