(function(){
"use strict";
const key="palmpay-ui-theme",root=document.documentElement;
let saved=null;
try{saved=localStorage.getItem(key);}catch(e){}
function apply(theme,persist){
 const light=theme==="light";
 root.dataset.theme=light?"light":"dark";
 const meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.setAttribute("content",light?"#f5f8f6":"#050505");
 const button=document.getElementById("themeToggle"),label=document.getElementById("themeLabel");
 if(button){button.setAttribute("aria-pressed",String(light));button.setAttribute("aria-label",light?"Switch to dark mode":"Switch to light mode");}
 if(label)label.textContent=light?"Dark mode":"Light mode";
 if(persist){try{localStorage.setItem(key,root.dataset.theme);}catch(e){}}
}
apply(saved==="light"?"light":"dark",false);
document.addEventListener("DOMContentLoaded",function(){
 apply(root.dataset.theme,false);
 const button=document.getElementById("themeToggle");
 if(button)button.addEventListener("click",function(){apply(root.dataset.theme==="light"?"dark":"light",true);});
});
})();