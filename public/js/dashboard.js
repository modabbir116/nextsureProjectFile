let orders=[], user=null;
function money(n){return '৳'+Number(n||0).toLocaleString('en-BD',{maximumFractionDigits:2})}
function esc(s){return String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
function roleLabel(r){return {'main-admin':'Main Admin','branch-admin':'Branch Admin','agency':'Agency','customer':'Customer'}[r]||r}
async function init(){
  if(!NS_AUTH.requireLogin())return;
  user=NS_AUTH.user();
  sideUser.textContent=(user.name||user.email)+' — '+roleLabel(user.role);
  roleText.textContent='Logged in as '+roleLabel(user.role);
  roleBox.textContent=roleLabel(user.role);
  topProfile.textContent=user.name||'Profile';
  if(user.role==='main-admin'){
    permissionLink.classList.remove('hidden'); topPermission.classList.remove('hidden'); bulkBillBox.classList.remove('hidden'); selectHead.classList.remove('hidden');
  }
  await loadOrders();
}
async function loadOrders(){ const res=await NS_AUTH.api('/api/get-orders'); orders=await res.json(); render(); }
function visibleOrders(){ const term=search.value.toLowerCase(), sf=statusFilter.value; return orders.filter(o=>{const txt=[o.orderId,o.customerName,o.contact,o.email,o.country,o.plan,o.createdByName].join(' ').toLowerCase(); return (!term||txt.includes(term)) && (!sf||(o.status||'Pending')===sf);}); }
function render(){ const list=visibleOrders(); totalOrders.textContent=list.length; pendingOrders.textContent=list.filter(o=>(o.status||'Pending')==='Pending').length; totalAmount.textContent=money(list.reduce((a,o)=>a+Number(o.calc?.totalPayable||o.total||0),0)); tbody.innerHTML=list.map((o,i)=>{const c=o.calc||{}; const canOpen=['main-admin','branch-admin'].includes(user.role); return `<tr class="border-t hover:bg-slate-50">${user.role==='main-admin'?`<td class="p-3"><input type="checkbox" class="orderCheck w-4 h-4" value="${esc(o.orderId)}" onchange="updateSelectedCount()"></td>`:''}<td class="p-3">${i+1}</td><td class="p-3">${new Date(o.createdAt).toLocaleString()}</td><td class="p-3 font-bold text-indigo-700"><button onclick="openOrder('${esc(o.orderId)}')" class="font-bold underline decoration-dotted">${esc(o.orderId)}</button></td><td class="p-3"><b>${esc(o.customerName)}</b><div class="text-xs text-slate-500">${esc(o.contact||'')}</div></td><td class="p-3">${esc(c.plan||o.plan||'')}</td><td class="p-3">${esc(o.country||'')}</td><td class="p-3">${esc(c.days||o.duration||'')}</td><td class="p-3 font-bold">${money(c.totalPayable||o.total)}</td><td class="p-3"><span class="px-2 py-1 rounded-lg bg-amber-100">${esc(o.status||'Pending')}</span></td><td class="p-3"><div class="flex gap-1 flex-wrap">${canOpen?`<button onclick="openOrder('${esc(o.orderId)}')" class="px-3 py-1 bg-indigo-600 text-white rounded-lg">Open</button>`:''}${user.role==='main-admin'?`<button onclick="createBill('${esc(o.orderId)}')" class="px-3 py-1 bg-emerald-600 text-white rounded-lg">Bill Create</button>`:''}${user.role==='branch-admin'?copyButtons(o):''}</div></td></tr>`}).join('') || `<tr><td colspan="11" class="p-6 text-center text-slate-500">No orders found</td></tr>`; updateSelectedCount(); }
function copyButtons(o){const fields={Order:o.orderId,Name:o.customerName,Mobile:o.contact,Email:o.email,Plan:o.calc?.plan||o.plan,Country:o.country,Duration:o.calc?.days||o.duration,Total:o.calc?.totalPayable||o.total,Status:o.status,Policy:o.policyNumber,MR:o.mrNumber}; return Object.entries(fields).map(([k,v])=>`<button title="Copy ${k}" onclick="copyText('${String(v||'').replace(/'/g,"\\'")}')" class="px-2 py-1 bg-slate-100 rounded">${k}</button>`).join('')}
function copyText(t){navigator.clipboard.writeText(t||''); Swal.fire({toast:true,position:'top-end',timer:1200,showConfirmButton:false,icon:'success',title:'Copied'});}
function openOrder(id){window.open('order-detail.html?id='+encodeURIComponent(id),'_blank')}
async function createBill(id){ const res=await NS_AUTH.api('/api/bills/create',{method:'POST',headers:NS_AUTH.headers(),body:JSON.stringify({orderId:id})}); const data=await res.json(); if(!res.ok||!data.success)return Swal.fire('Error',data.message||'Bill failed','error'); window.open(data.url,'_blank'); }
function selectedOrderIds(){ return [...document.querySelectorAll('.orderCheck:checked')].map(x=>x.value); }
function updateSelectedCount(){ if(window.selectedCount) selectedCount.textContent=selectedOrderIds().length+' selected'; }
function toggleAllOrders(checked){ document.querySelectorAll('.orderCheck').forEach(x=>x.checked=checked); updateSelectedCount(); }
async function createSelectedBills(){ const orderIds=selectedOrderIds(); if(!orderIds.length)return Swal.fire('Select Order ID','কমপক্ষে ১টা order select করুন','warning'); const res=await NS_AUTH.api('/api/bills/create-bulk',{method:'POST',headers:NS_AUTH.headers(),body:JSON.stringify({orderIds})}); const data=await res.json(); if(!res.ok||!data.success)return Swal.fire('Error',data.message||'Bulk bill failed','error'); Swal.fire('Bills Created',`${data.count} bill created. New windows will open.`, 'success'); (data.bills||[]).forEach((b,i)=>setTimeout(()=>window.open(b.url,'_blank'),i*250)); }
search.addEventListener('input',render); statusFilter.addEventListener('change',render); init();
