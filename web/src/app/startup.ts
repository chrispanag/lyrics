export const STARTUP_ATTRIBUTE = "data-starting";

export const STARTUP_BOOT_SCRIPT =
  'try{if(!sessionStorage.getItem("lyrics:started")){' +
  'sessionStorage.setItem("lyrics:started","1");' +
  `document.documentElement.setAttribute("${STARTUP_ATTRIBUTE}","");` +
  'document.addEventListener("readystatechange",function(){' +
  'if(document.querySelector("[data-public-ready]")){' +
  `document.documentElement.removeAttribute("${STARTUP_ATTRIBUTE}");` +
  'performance.mark("songfolio-public-ready")}' +
  "},{once:true})" +
  "}}catch(e){}";
