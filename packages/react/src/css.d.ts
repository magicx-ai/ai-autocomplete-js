declare module "*.module.css" {
  const classes: Record<string, string>;
  // biome-ignore lint/style/noDefaultExport: CSS Modules require default export
  export default classes;
}
