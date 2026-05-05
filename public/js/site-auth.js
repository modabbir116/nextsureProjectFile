(function(){
  const token=localStorage.getItem('nextsure_auth_token'); let user=null; try{user=JSON.parse(localStorage.getItem('nextsure_auth_user')||'null')}catch(e){}
  const box=document.createElement('div'); box.style.cssText='position:fixed;right:18px;top:18px;z-index:99999;font-family:Inter,Arial';
  if(token && user){ box.innerHTML=`<div style="display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e5e7eb;border-radius:999px;padding:8px 12px;box-shadow:0 10px 30px #0002"><img src="${user.photoURL||'images/nextsurelogo.png'}" style="width:32px;height:32px;border-radius:50%;object-fit:cover"><a href="profile.html" style="font-weight:700;color:#0f172a;text-decoration:none">${user.name||user.email}</a><a href="dashboard.html" style="color:#4f46e5;text-decoration:none;font-size:13px">Dashboard</a></div>`; }
  else { box.innerHTML=`<a href="login.html" style="display:inline-block;background:#4f46e5;color:white;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:700;box-shadow:0 10px 30px #0002">Login</a>`; }
  document.addEventListener('DOMContentLoaded',()=>document.body.appendChild(box));
})();
