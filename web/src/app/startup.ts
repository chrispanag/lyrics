export const STARTUP_ATTRIBUTE = "data-starting";

// Run before the splash can paint. A plain link can start a new document in
// the same tab. If storage is unavailable, skip the splash rather than replay it.
export const STARTUP_BOOT_SCRIPT =
  'try{if(!sessionStorage.getItem("lyrics:started")){' +
  'sessionStorage.setItem("lyrics:started","1");' +
  `document.documentElement.setAttribute("${STARTUP_ATTRIBUTE}","");` +
  // Once parsing finishes, a server-rendered catalog or song can be read
  // immediately. Auth guards and missing data still wait for React.
  'document.addEventListener("readystatechange",function(){' +
  'if(document.querySelector("[data-public-ready]")){' +
  `document.documentElement.removeAttribute("${STARTUP_ATTRIBUTE}");` +
  'performance.mark("songfolio-public-ready")}' +
  "},{once:true})" +
  "}}catch(e){}";
