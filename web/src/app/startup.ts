export const STARTUP_ATTRIBUTE = "data-starting";

// Run before the splash can paint. A plain link can start a new document in
// the same tab. If storage is unavailable, skip the splash rather than replay it.
export const STARTUP_BOOT_SCRIPT =
  'try{if(!sessionStorage.getItem("lyrics:started")){' +
  'sessionStorage.setItem("lyrics:started","1");' +
  `document.documentElement.setAttribute("${STARTUP_ATTRIBUTE}","")` +
  "}}catch(e){}";
