/* ═══════════ OLYMPATH SHARED MOBILE NAV JS ═══════════ */
(function(){
  // Inject bottom nav + mobile menu into every page
  var PAGE_ID = document.body.dataset.page || '';
  var NAV_PAGES = [
    {href:'explorelimits-dashboard.html', ico:'📊', lb:'Home',    id:'dashboard'},
    {href:'explorelimits-map-v8.html',    ico:'🗺',  lb:'Map',     id:'map'},
    {href:'explorelimits-problems-v2.html',ico:'⚡', lb:'Problems',id:'problems'},
    {href:'explorelimits-contests.html',  ico:'🏆',  lb:'Contests',id:'contests'},
    {href:'explorelimits-profile.html',   ico:'👤',  lb:'Profile', id:'profile'},
  ];
  var MENU_PAGES = [
    {href:'explorelimits-dashboard.html',  lb:'📊 Dashboard',  id:'dashboard'},
    {href:'explorelimits-map-v8.html',     lb:'🗺 Study Map',  id:'map'},
    {href:'explorelimits-problems-v2.html',lb:'⚡ Problems',   id:'problems'},
    {href:'explorelimits-contests.html',   lb:'🏆 Contests',   id:'contests'},
    {href:'explorelimits-forum.html',      lb:'💬 Forum',      id:'forum'},
    {href:'explorelimits-flashcards.html', lb:'🃏 Flashcards', id:'flashcards'},
    {href:'explorelimits-study-plan.html', lb:'📋 Study Plan', id:'study-plan'},
    {href:'explorelimits-notebook.html',   lb:'📓 Notebook',   id:'notebook'},
    {href:'explorelimits-progress.html',   lb:'📈 Progress',   id:'progress'},
    {href:'explorelimits-library.html',    lb:'📚 Library',    id:'library'},
    {href:'explorelimits-analytics.html',  lb:'📉 Analytics',  id:'analytics'},
    {href:'explorelimits-leaderboard.html',lb:'🎖 Rankings',   id:'leaderboard'},
    {href:'explorelimits-profile.html',    lb:'👤 Profile',    id:'profile'},
  ];

  function isActive(href){ return window.location.pathname.endsWith(href) || window.location.href.includes(href); }

  // Bottom nav
  var bn = document.createElement('nav');
  bn.className = 'op-mob-bottom-nav';
  bn.innerHTML = NAV_PAGES.map(function(p){
    return '<a class="op-bn-a'+(isActive(p.href)?' on':'')+'" href="'+p.href+'"><span class="op-bn-ico">'+p.ico+'</span><span class="op-bn-lb">'+p.lb+'</span></a>';
  }).join('');
  document.body.appendChild(bn);

  // Mobile menu overlay
  var mm = document.createElement('div');
  mm.className = 'op-mob-menu';
  mm.id = 'op-mob-menu';
  mm.innerHTML = MENU_PAGES.map(function(p){
    return '<a class="op-mm-a'+(isActive(p.href)?' on':'')+'" href="'+p.href+'" onclick="closeOP_MobMenu()">'+p.lb+'</a>';
  }).join('');
  document.body.appendChild(mm);

  // Update nav avatar from localStorage
  document.addEventListener('DOMContentLoaded', function(){
    try{
      var u = JSON.parse(localStorage.getItem('explorelimits_user_v1')||'null');
      if(u && u.loggedIn){
        var ava = document.getElementById('nav-ava');
        if(ava){
          ava.textContent = (u.fname||'A').charAt(0).toUpperCase();
          if(u.avatarGradient) ava.style.background = u.avatarGradient;
        }
      }
    }catch(e){}
  });
})();

function toggleOP_MobMenu(btn){
  var m = document.getElementById('op-mob-menu');
  if(!m) return;
  var open = m.classList.toggle('active');
  if(btn){
    var spans = btn.querySelectorAll('span');
    if(open){
      spans[0].style.transform='translateY(6px) rotate(45deg)';spans[0].style.background='var(--lime)';
      spans[1].style.opacity='0';
      spans[2].style.transform='translateY(-6px) rotate(-45deg)';spans[2].style.background='var(--lime)';
    } else {
      spans[0].style.transform='';spans[0].style.background='';
      spans[1].style.opacity='';
      spans[2].style.transform='';spans[2].style.background='';
    }
  }
}
function closeOP_MobMenu(){
  var m = document.getElementById('op-mob-menu');
  if(m) m.classList.remove('active');
}
window.toggleOP_MobMenu = toggleOP_MobMenu;
window.closeOP_MobMenu = closeOP_MobMenu;
/* ═══════════════════════════════════════════════════ */
