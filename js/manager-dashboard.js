/* Manager dashboard overview. Does not modify stored CRM records. */
(() => {
  const K={session:'pinnapay_demo_session',users:'pinnapay_users_v1',leads:'pinnapay_leads_v1',merchants:'pinnapay_merchants_v1',apps:'pinnapay_applications_v1',targets:'pinnapay_targets_v1'};
  const $=id=>document.getElementById(id);
  const read=k=>{try{const v=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(v)?v:[]}catch{return[]}};
  let session;try{session=JSON.parse(localStorage.getItem(K.session)||'null')}catch{}
  const section=document.querySelector('.manager-content');
  if(!session){section.innerHTML='<div class="manager-alert">No active login session found. Please sign in first.</div>';return}
  const users=read(K.users);
  const manager=users.find(u=>(session.userId&&u.id===session.userId)||(session.id&&u.id===session.id)||(session.email&&String(u.email).toLowerCase()===String(session.email).toLowerCase())||(session.username&&String(u.email).toLowerCase()===String(session.username).toLowerCase()))||users.find(u=>u.role==='Manager'&&u.name===session.name);
  const name=manager?.name||session.name||'Manager';
  const ids=Array.isArray(manager?.assignedAgents)?manager.assignedAgents:[];
  const agents=users.filter(u=>u.role==='Agent'&&ids.includes(u.id)&&u.status!=='Inactive');
  const names=agents.map(a=>String(a.name||'').trim()).filter(Boolean);
  const norm=v=>String(v||'').trim().toLowerCase();
  const inTeam=r=>names.some(n=>norm(n)===norm(r.agent||r.employee||r.employeeName));
  const leads=read(K.leads).filter(inTeam), merchants=read(K.merchants).filter(inTeam), apps=read(K.apps).filter(inTeam);
  const targets=read(K.targets).filter(t=>names.some(n=>norm(n)===norm(t.employeeName||t.employee)));
  const fmt=n=>Number(n||0).toLocaleString(), initials=s=>String(s||'M').split(/\\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  const esc=s=>String(s||'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c]));
  $('managerName').textContent=name;$('sidebarManagerName').textContent=name;$('managerInitial').textContent=initials(name);$('managerAvatar').textContent=initials(name);
  $('managerDate').textContent=new Date().toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  $('teamAgentsCount').textContent=fmt(agents.length);$('teamLeadsCount').textContent=fmt(leads.length);$('teamMerchantsCount').textContent=fmt(merchants.length);
  $('teamApplicationsCount').textContent=fmt(apps.filter(a=>!['Approved','Activated','Rejected'].includes(a.status)).length);
  const stages=['New','Contacted','Interested','Negotiation','Closed Won'];
  $('teamLeadStatuses').innerHTML=leads.length?stages.map(s=>{const n=leads.filter(l=>norm(l.status)===norm(s)).length,p=Math.round(n/leads.length*100);return `<div class="manager-status-row"><div class="manager-status-meta"><strong>${s}</strong><span>${n} · ${p}%</span></div><div class="manager-progress"><i style="width:${p}%"></i></div></div>`}).join(''):'<div class="manager-empty">No leads are currently assigned to your team.</div>';
  $('teamAgentList').innerHTML=agents.length?agents.map(a=>{const l=leads.filter(x=>norm(x.agent)===norm(a.name)).length,m=merchants.filter(x=>norm(x.agent)===norm(a.name)).length;return `<div class="manager-team-person"><div class="manager-team-avatar">${initials(a.name)}</div><div><strong>${esc(a.name)}</strong><span>${esc(a.email||'Sales Agent')}</span></div><div class="manager-team-count">${l} leads · ${m} merchants</div></div>`}).join(''):'<div class="manager-empty">No agents assigned yet. Assign agents to this Manager in Admin → User Management.</div>';
  $('teamPerformanceBody').innerHTML=agents.length?agents.map(a=>{const l=leads.filter(x=>norm(x.agent)===norm(a.name)).length,m=merchants.filter(x=>norm(x.agent)===norm(a.name)).length,s=targets.filter(t=>norm(t.employeeName||t.employee)===norm(a.name)).reduce((v,t)=>v+Number(t.salesValueAchieved||0),0);return `<tr><td><div class="agent-person"><i>${initials(a.name)}</i><b>${esc(a.name)}</b></div></td><td>${fmt(l)}</td><td>${fmt(m)}</td><td>$${fmt(s)}</td></tr>`}).join(''):'<tr><td colspan="4">No assigned agents to display.</td></tr>';
  $('refreshManager').onclick=()=>location.reload();
  $('managerLogout').onclick=()=>{localStorage.removeItem(K.session);location.href='../login.html'};
  $('managerSearch').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.currentTarget.value.trim())location.href='../admin/leads.html?search='+encodeURIComponent(e.currentTarget.value.trim())});
})();