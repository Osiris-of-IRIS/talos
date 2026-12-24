/** Open a page from outside the router, such as a notification. The app shell puts the router in, so that it can ask before
 * something is lost (ADR-0096 §2); until then the address does it. */
let open = (path: string): void => {
  window.location.hash = path;
};
export const openPage = (path: string): void => open(path);
export const setPageOpener = (opener: (path: string) => void): void => {
  open = opener;
};
