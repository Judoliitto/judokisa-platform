/** An imported SVG file is its address on the site; the app's bundler serves it. */
declare module "*.svg" {
  const url: string;
  export default url;
}
