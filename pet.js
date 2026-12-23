/* 自动工程实作课 宠物：画图（老师页、学生页、游戏里都用这一份；从 Server.py 搬过来的）
   商店清单 IOTPET.ITEMS 是登入后从 Supabase 的 pet_items 读进来的 */
(function(){
  var SP = {
    dog:    {nm:"小狗", main:"#E9B872", light:"#F8DDB0", dark:"#B9773F", nose:"#3A2618"},
    cat:    {nm:"小猫", main:"#A7B1C6", light:"#EEF1F7", dark:"#6E7891", nose:"#F48FB1"},
    rabbit: {nm:"兔子", main:"#F3EEE6", light:"#FFFFFF", dark:"#D8CFC2", nose:"#F48FB1", inner:"#F7B5C5"},
    robot:  {nm:"小机器人", bot:1, main:"#8FD3E8", light:"#D7F2FA", dark:"#3A7A90", nose:"#3A7A90", eye:"#7CFFB2", scr:"#102A33"},
    mechdog:{nm:"机械狗", bot:1, main:"#F6A04D", light:"#FFE0B2", dark:"#8D4E1A", eye:"#40C4FF", scr:"#1B1B1B", acc:"#40C4FF"},
    tank:   {nm:"履带战车", bot:1, main:"#7FA05A", light:"#C5D9A8", dark:"#3F5A2A", eye:"#FFEB3B", scr:"#13261A", acc:"#FFB300"},
    drone:  {nm:"无人机", bot:1, main:"#ECEFF1", light:"#FFFFFF", dark:"#607D8B", eye:"#FF5252", scr:"#0D1B2A", acc:"#E53935"},
    mecha:  {nm:"机甲战士", bot:1, main:"#6C5BB5", light:"#B9AEEA", dark:"#2E2366", eye:"#FF4081", scr:"#12061F", acc:"#FFD54F"},
    // V9.1 新增：只有新画风（C 批图片），没有手绘向量版
    fox:     {nm:"小狐狸", img:1, main:"#E8743B", light:"#FCE3D2", dark:"#9C4317", nose:"#3A2618"},
    penguin: {nm:"企鹅", img:1, main:"#7D7F8C", light:"#F3EEE6", dark:"#4A4C57", nose:"#F2A541"},
    owl:     {nm:"猫头鹰", img:1, main:"#B98A5E", light:"#F1E2CC", dark:"#7A5634", nose:"#F2A541"},
    mechdino:{nm:"机械恐龙", bot:1, img:1, main:"#D9C1A3", light:"#F4E9DA", dark:"#6B5B4B", eye:"#40E0D0", scr:"#1B1B1B", acc:"#40E0D0"},
    mechcrab:{nm:"机械蟹", bot:1, img:1, main:"#D9C1A3", light:"#F4E9DA", dark:"#6B5B4B", eye:"#40E0D0", scr:"#1B1B1B", acc:"#40E0D0"},
    orb:     {nm:"球形机器人", bot:1, img:1, main:"#D9C1A3", light:"#F4E9DA", dark:"#6B5B4B", eye:"#40E0D0", scr:"#1B1B1B", acc:"#40E0D0"}
  };
  var STAGE_BOT = ["零件包","原型机","测试版","量产版","终极型"];
  function isBot(p){ var k=p&&p.species; return !!(SP[k]&&SP[k].bot); }
  function famOf(p){ return isBot(p)?"bot":"pet"; }
  // 6.1 J05：EN 名字（LANG 是 index.html 的全域变数）
  var STAGE_BOT_EN = ["Parts kit","Prototype","Beta","Production model","Ultimate"];
  var STAGES_EN = ["Baby","Kid","Teen","Grown-up","IoT Engineer"];
  var SP_EN = {dog:"Puppy",cat:"Kitten",rabbit:"Bunny",robot:"Mini robot",mechdog:"Robo dog",tank:"Tank bot",drone:"Drone",mecha:"Mecha warrior",fox:"Fox cub",penguin:"Penguin",owl:"Owl",mechdino:"Robo dino",mechcrab:"Robo crab",orb:"Orb bot"};
  function isEn(){ return typeof LANG!=="undefined" && LANG==="en"; }
  function stageName(p,i){ if(isEn()) return isBot(p)?STAGE_BOT_EN[i]:STAGES_EN[i]; return isBot(p)?STAGE_BOT[i]:STAGES[i][1]; }
  function spName(k){ return isEn() && SP_EN[k] ? SP_EN[k] : (SP[k]?SP[k].nm:k); }
  var ITEMS = [];
  var STAGES = [[0, "宝宝"], [10, "小朋友"], [30, "少年"], [60, "大人"], [100, "IoT 工程师"]];
  function stageOf(xp){ var s=0; for(var i=0;i<STAGES.length;i++) if(xp>=STAGES[i][0]) s=i; return s; }
  function moodOf(p){ if(!p) return "ok"; if(p.hospital) return "hospital"; if(p.hp<=30) return "weak"; if(p.hp>=80) return "happy"; return "ok"; }

  var CSS = ".ipet .ip-bob{animation:ipbob 2.6s ease-in-out infinite}@keyframes ipbob{50%{transform:translateY(2.5px)}}"+
    ".ipet .ip-breathe{animation:ipbr 2.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center bottom}@keyframes ipbr{50%{transform:scale(1.025,.975)}}"+
    ".ipet .ip-wag{animation:ipwag .45s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:left bottom}@keyframes ipwag{from{transform:rotate(-12deg)}to{transform:rotate(16deg)}}"+
    ".ipet.m-happy .ip-wag{animation-duration:.2s}.ipet.m-weak .ip-wag,.ipet.m-hospital .ip-wag{animation:none}"+
    ".ipet .ip-blink{animation:ipbl 3.6s steps(1) infinite}@keyframes ipbl{0%,93%{opacity:1}94%,100%{opacity:0}}"+
    ".ipet .ip-earL{animation:ipearL 3s ease-in-out infinite;transform-box:fill-box;transform-origin:center bottom}.ipet .ip-earR{animation:ipearR 3s ease-in-out infinite .4s;transform-box:fill-box;transform-origin:center bottom}"+
    "@keyframes ipearL{0%,80%,100%{transform:rotate(0)}88%{transform:rotate(-10deg)}}@keyframes ipearR{0%,80%,100%{transform:rotate(0)}88%{transform:rotate(10deg)}}"+
    ".ipet .ip-ant{animation:ipant 1.2s steps(2) infinite}@keyframes ipant{50%{fill:#FFF59D}}"+
    ".ipet .ip-z{animation:ipz 2.4s ease-out infinite}.ipet .ip-z2{animation-delay:1.2s}@keyframes ipz{from{opacity:0;transform:translate(0,6px)}30%{opacity:1}to{opacity:0;transform:translate(12px,-22px)}}"+
    ".ipet .ip-sweat{animation:ipsw 1.4s ease-in infinite}@keyframes ipsw{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(10px)}}"+
    ".ipet.m-weak .ip-all{filter:saturate(.45) brightness(.92)}"+
    ".ipet.jump .ip-all{animation:ipjump .5s ease-out 2}@keyframes ipjump{40%{transform:translateY(-18px)}}"+
    ".ipet.shake .ip-all{animation:ipshake .12s linear 6}@keyframes ipshake{50%{transform:translateX(4px)}}"+
    ".ipet .ip-wing{animation:ipwing 1.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes ipwing{50%{transform:scaleY(.92) translateY(-3px)}}"+
    ".ipet .ip-flame{animation:ipfl .18s steps(2) infinite}@keyframes ipfl{50%{opacity:.55}}"+
    ".ipet .ip-rotor{animation:iprot .14s linear infinite;transform-box:fill-box;transform-origin:center}@keyframes iprot{50%{transform:scaleX(.25)}}"+
    ".ipet .ip-toy{animation:iptoy 2.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes iptoy{50%{transform:translateX(-6px) rotate(-30deg)}}"+
    ".ipet.spin .ip-all{animation:ipspin .7s ease-in-out;transform-box:fill-box;transform-origin:center}@keyframes ipspin{to{transform:rotate(360deg)}}"+
    ".ipet.dance .ip-all{animation:ipdance 1.6s ease-in-out;transform-box:fill-box;transform-origin:center bottom}@keyframes ipdance{15%{transform:rotate(-10deg) translateY(-4px)}30%{transform:rotate(10deg)}45%{transform:rotate(-10deg) translateY(-6px)}60%{transform:rotate(10deg)}75%{transform:scale(1.06,.94)}}"+
    ".ipet .ip-halo{animation:iphalo 2.4s ease-in-out infinite}@keyframes iphalo{50%{transform:translateY(-3px);opacity:.85}}"+
    "@media (prefers-reduced-motion:reduce){.ipet *,.ipet.spin .ip-all,.ipet.dance .ip-all{animation:none!important}}";
  var cssDone = false;
  function injectCSS(){ if(cssDone || typeof document==="undefined") return; cssDone=true; var s=document.createElement("style"); s.textContent=CSS; document.head.appendChild(s); }

  function eyes(m, sp){
    if(m==="happy") return '<path d="M74 98 q8 -10 16 0 M110 98 q8 -10 16 0" stroke="#2B1D14" stroke-width="4.5" fill="none" stroke-linecap="round"/>';
    // 战斗脸（Boss 战用）：眉毛压下来、眼睛眯成三角
    if(m==="fight") return '<path d="M68 85 L94 95 M132 85 L106 95" stroke="#2B1D14" stroke-width="6" stroke-linecap="round"/>'+
      '<path d="M72 95 L92 101 Q85 111 75 105 Z M128 95 L108 101 Q115 111 125 105 Z" fill="#2B1D14"/><circle cx="84" cy="103" r="2.2" fill="#fff"/><circle cx="116" cy="103" r="2.2" fill="#fff"/>';
    if(m==="hospital") return '<path d="M74 100 q8 6 16 0 M110 100 q8 6 16 0" stroke="#2B1D14" stroke-width="4" fill="none" stroke-linecap="round"/>';
    // 得意脸（亲密度 Lv6 解锁）：半闭眼 + 一边眉毛挑高
    if(m==="smug") return '<path d="M70 84 q12 -8 22 -2 M108 88 q10 -2 22 2" stroke="#2B1D14" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M73 99 h18 v3 q-9 7 -18 0 Z M109 99 h18 v3 q-9 7 -18 0 Z" fill="#2B1D14"/><path d="M73 99 h18 M109 99 h18" stroke="#2B1D14" stroke-width="3.5" stroke-linecap="round"/>';
    if(m==="weak") return '<g><path d="M73 94 l17 4 M127 94 l-17 4" stroke="#2B1D14" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="82" cy="102" rx="6" ry="4.5" fill="#2B1D14"/><ellipse cx="118" cy="102" rx="6" ry="4.5" fill="#2B1D14"/></g>';
    return '<g class="ip-blink"><ellipse cx="82" cy="99" rx="8" ry="9.5" fill="#2B1D14"/><ellipse cx="118" cy="99" rx="8" ry="9.5" fill="#2B1D14"/><circle cx="85" cy="95" r="3.2" fill="#fff"/><circle cx="121" cy="95" r="3.2" fill="#fff"/><circle cx="79.5" cy="103" r="1.4" fill="#fff" opacity=".7"/><circle cx="115.5" cy="103" r="1.4" fill="#fff" opacity=".7"/></g>';
  }
  function robotEyes(m, e){
    e = e || "#7CFFB2";
    if(m==="standby") return '';
    if(m==="happy") return '<path d="M74 100 q8 -10 16 0 M110 100 q8 -10 16 0" stroke="'+e+'" stroke-width="5" fill="none" stroke-linecap="round"/>';
    if(m==="fight") return '<g fill="'+e+'"><path d="M72 90 L92 98 L91 107 L73 104 Z M128 90 L108 98 L109 107 L127 104 Z"/></g>';
    if(m==="hospital") return '<path d="M74 100 h16 M110 100 h16" stroke="'+e+'" stroke-width="4" stroke-linecap="round" opacity=".6"/>';
    if(m==="smug") return '<g fill="'+e+'"><rect x="75" y="98" width="14" height="8" rx="3"/><rect x="111" y="98" width="14" height="8" rx="3"/></g><path d="M74 90 l16 -4 M110 86 l16 4" stroke="'+e+'" stroke-width="3" stroke-linecap="round"/>';
    if(m==="weak") return '<g fill="#FFB74D"><rect x="74" y="98" width="16" height="6" rx="3"/><rect x="110" y="98" width="16" height="6" rx="3"/></g>';
    return '<g class="ip-blink" fill="'+e+'"><rect x="75" y="90" width="14" height="18" rx="5"/><rect x="111" y="90" width="14" height="18" rx="5"/></g>';
  }
  function botMouth(m, e){ if(m==="standby") return ''; if(m==="smug") return '<path d="M90 114 q12 4 22 -4" stroke="'+e+'" stroke-width="3.5" fill="none" stroke-linecap="round"/>'; if(m==="fight") return '<path d="M86 115 l7 -5 l7 5 l7 -5 l7 5" stroke="'+e+'" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'; return (m==="happy"||m==="ok") ? '<path d="M88 112 q12 8 24 0" stroke="'+e+'" stroke-width="3.5" fill="none" stroke-linecap="round"/>' : '<path d="M90 114 h20" stroke="'+e+'" stroke-width="3" opacity=".7"/>'; }
  function botHead(sp, c, m){
    var E=robotEyes(m,c.eye), M=botMouth(m,c.eye), blush='<circle cx="70" cy="126" r="5" fill="#FF8A80" opacity=".5"/><circle cx="130" cy="126" r="5" fill="#FF8A80" opacity=".5"/>';
    if(sp==="mechdog") return '<path d="M60 70 Q60 56 74 56 H126 Q140 56 140 70 V116 Q140 132 124 132 H76 Q60 132 60 116 Z" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="3"/><rect x="68" y="72" width="64" height="44" rx="12" fill="'+c.scr+'"/>'+E+M+'<rect x="86" y="120" width="28" height="14" rx="6" fill="'+c.light+'" stroke="'+c.dark+'" stroke-width="2"/><ellipse cx="100" cy="124" rx="6" ry="4" fill="#212121"/>';
    if(sp==="tank") return '<rect x="54" y="62" width="92" height="70" rx="12" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="3"/><path d="M58 70 h20 l-8 10 h-12 Z M126 122 h16 v6 h-22 Z" fill="'+c.dark+'" opacity=".35"/><rect x="66" y="74" width="68" height="44" rx="8" fill="'+c.scr+'"/>'+E+M+'<g fill="'+c.dark+'"><circle cx="62" cy="126" r="3"/><circle cx="138" cy="126" r="3"/><circle cx="62" cy="68" r="3"/><circle cx="138" cy="68" r="3"/></g>';
    if(sp==="drone") return '<path d="M56 110 Q56 56 100 56 Q144 56 144 110 Q144 132 122 132 H78 Q56 132 56 110 Z" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="3"/><rect x="66" y="76" width="68" height="42" rx="18" fill="'+c.scr+'"/>'+E+M+'<rect x="66" y="122" width="68" height="5" rx="2.5" fill="'+c.acc+'"/>';
    if(sp==="mecha") return '<path d="M62 64 L100 52 L138 64 L144 112 L120 134 H80 L56 112 Z" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="3" stroke-linejoin="round"/><path d="M66 84 H134 L127 114 H73 Z" fill="'+c.scr+'"/>'+E+'<path d="M88 122 h24 M91 127 h18" stroke="'+c.dark+'" stroke-width="2.5" stroke-linecap="round"/>';
    return '<rect x="56" y="54" width="88" height="80" rx="22" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="3"/><rect x="66" y="72" width="68" height="48" rx="12" fill="'+c.scr+'"/>'+E+M+blush;
  }
  function botEars(sp, c){
    if(sp==="mechdog") return '<g class="ip-earL"><path d="M66 62 L58 26 L92 56 Z" fill="'+c.dark+'"/><path d="M68 56 L64 36 L84 53 Z" fill="'+c.acc+'" opacity=".8"/></g><g class="ip-earR"><path d="M134 62 L142 26 L108 56 Z" fill="'+c.dark+'"/><path d="M132 56 L136 36 L116 53 Z" fill="'+c.acc+'" opacity=".8"/></g>';
    if(sp==="tank") return '<g><path d="M124 62 V36" stroke="'+c.dark+'" stroke-width="4"/><rect x="117" y="28" width="16" height="9" rx="2" fill="'+c.dark+'"/><circle class="ip-ant" cx="80" cy="56" r="5" fill="'+c.acc+'"/><rect x="44" y="82" width="10" height="30" rx="3" fill="'+c.dark+'"/><rect x="146" y="82" width="10" height="30" rx="3" fill="'+c.dark+'"/></g>';
    if(sp==="drone") return '<g><path d="M62 76 L28 56 M138 76 L172 56" stroke="'+c.dark+'" stroke-width="5" stroke-linecap="round"/><circle cx="28" cy="56" r="5" fill="'+c.dark+'"/><circle cx="172" cy="56" r="5" fill="'+c.dark+'"/><ellipse class="ip-rotor" cx="28" cy="50" rx="24" ry="4" fill="#90A4AE" opacity=".85"/><ellipse class="ip-rotor" cx="172" cy="50" rx="24" ry="4" fill="#90A4AE" opacity=".85"/><path d="M28 56 v-6 M172 56 v-6" stroke="'+c.dark+'" stroke-width="3"/></g>';
    if(sp==="mecha") return '<g><path d="M56 78 L40 72 L42 112 L56 106 Z M144 78 L160 72 L158 112 L144 106 Z" fill="'+c.dark+'"/><path d="M100 58 L72 30 L96 52 Z M100 58 L128 30 L104 52 Z" fill="'+c.acc+'" stroke="#F9A825" stroke-width="1.5" stroke-linejoin="round"/><circle cx="100" cy="58" r="4.5" fill="'+c.eye+'"/></g>';
    return '<g><path d="M100 50 V30" stroke="'+c.dark+'" stroke-width="4"/><circle class="ip-ant" cx="100" cy="26" r="7" fill="#FF7043"/><rect x="52" y="86" width="10" height="24" rx="4" fill="'+c.dark+'"/><rect x="138" y="86" width="10" height="24" rx="4" fill="'+c.dark+'"/></g>';
  }
  function botTail(sp, c){
    if(sp==="mechdog") return '<g transform="translate(132 150)"><g class="ip-wag"><path d="M0 0 Q18 -8 20 -30" stroke="'+c.dark+'" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="7 3"/><circle cx="20" cy="-33" r="5" fill="'+c.acc+'"/></g></g>';
    if(sp==="tank") return '<g transform="translate(140 132)"><rect x="0" y="0" width="8" height="26" rx="2" fill="'+c.dark+'"/><circle class="ip-z" cx="4" cy="-6" r="5" fill="#B0BEC5" opacity=".7"/><circle class="ip-z ip-z2" cx="6" cy="-6" r="4" fill="#CFD8DC" opacity=".7"/></g>';
    if(sp==="drone"||sp==="mecha") return '';
    return '<g transform="translate(134 160)"><g class="ip-wag"><path d="M0 0 q14 -4 16 -18" stroke="'+c.dark+'" stroke-width="4" fill="none"/><circle cx="16" cy="-20" r="5" fill="#FF7043"/></g></g>';
  }
  function botBody(sp, c){
    var arms='<ellipse cx="76" cy="156" rx="10" ry="13" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="1.5"/><ellipse cx="124" cy="156" rx="10" ry="13" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="1.5"/>';
    var panel='<rect x="80" y="138" width="40" height="26" rx="6" fill="'+c.light+'"/><circle cx="92" cy="151" r="4" fill="#FF7043"/><circle cx="108" cy="151" r="4" fill="#66BB6A"/>';
    if(sp==="tank") return '<g class="ip-breathe"><rect x="62" y="130" width="76" height="40" rx="10" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="2"/>'+panel+'<rect x="48" y="166" width="104" height="24" rx="12" fill="#37474F"/><g fill="#90A4AE">'+[62,80,100,120,138].map(function(x){return '<circle cx="'+x+'" cy="178" r="6.5"/>';}).join('')+'</g><path d="M54 166 h92" stroke="#263238" stroke-width="3" stroke-dasharray="5 4"/></g>';
    if(sp==="drone") return '<g class="ip-breathe"><ellipse cx="100" cy="150" rx="34" ry="24" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="2"/><rect x="86" y="142" width="28" height="16" rx="5" fill="'+c.scr+'"/><circle cx="100" cy="150" r="5" fill="'+c.acc+'" class="ip-ant"/><path d="M76 168 v12 M124 168 v12 M62 182 h30 M108 182 h30" stroke="'+c.dark+'" stroke-width="4" stroke-linecap="round"/></g>';
    if(sp==="mecha") return '<g class="ip-breathe"><path d="M64 128 H136 L128 174 H72 Z" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="2.5" stroke-linejoin="round"/><path d="M80 134 L100 146 L120 134" stroke="'+c.light+'" stroke-width="3" fill="none"/><circle cx="100" cy="156" r="8" fill="'+c.eye+'" class="ip-ant"/><rect x="52" y="134" width="14" height="32" rx="4" fill="'+c.dark+'"/><rect x="134" y="134" width="14" height="32" rx="4" fill="'+c.dark+'"/><rect x="70" y="172" width="22" height="16" rx="3" fill="'+c.dark+'"/><rect x="108" y="172" width="22" height="16" rx="3" fill="'+c.dark+'"/></g>';
    if(sp==="mechdog") return '<g class="ip-breathe"><ellipse cx="100" cy="150" rx="40" ry="31" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="1.5"/>'+panel+'<g fill="'+c.dark+'"><rect x="66" y="168" width="16" height="20" rx="4"/><rect x="118" y="168" width="16" height="20" rx="4"/></g><g fill="'+c.light+'"><rect x="64" y="182" width="20" height="7" rx="3"/><rect x="116" y="182" width="20" height="7" rx="3"/></g></g>';
    return '<g class="ip-breathe"><ellipse cx="100" cy="150" rx="40" ry="33" fill="'+c.main+'"/>'+panel+arms+'<ellipse cx="80" cy="180" rx="14" ry="8" fill="'+c.light+'" stroke="'+c.dark+'" stroke-width="1.5"/><ellipse cx="120" cy="180" rx="14" ry="8" fill="'+c.light+'" stroke="'+c.dark+'" stroke-width="1.5"/></g>';
  }
  function hat(id){
    switch(id){
      case "party": return '<g transform="translate(100 56)"><path d="M-20 0 L0 -44 L20 0 Z" fill="#E57373"/><path d="M-14 -12 L14 -12 M-8 -26 L8 -26" stroke="#FFF59D" stroke-width="4"/><circle cy="-46" r="6" fill="#FFD54F"/><ellipse rx="22" ry="5" fill="#C62828"/></g>';
      case "cap": return '<g transform="translate(100 58)"><path d="M-36 4 Q-36 -32 0 -32 Q36 -32 36 4 Z" fill="#1E88E5"/><path d="M8 2 Q40 -2 58 8 Q30 12 6 8 Z" fill="#1565C0"/><circle cy="-31" r="4" fill="#0D47A1"/><text x="0" y="-6" text-anchor="middle" font-size="13" font-weight="900" fill="#fff" font-family="sans-serif">IoT</text></g>';
      case "flower": return '<g transform="translate(134 58)">'+[0,72,144,216,288].map(function(a){return '<ellipse rx="7" ry="11" transform="rotate('+a+') translate(0 -9)" fill="#FFF176" stroke="#F9A825" stroke-width="1.5"/>';}).join('')+'<circle r="6" fill="#FF8A65"/></g>';
      case "crown": return '<g transform="translate(100 56)"><path d="M-26 2 L-26 -22 L-13 -10 L0 -30 L13 -10 L26 -22 L26 2 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="2.5"/><circle cx="0" cy="-8" r="4" fill="#E53935"/><circle cx="-15" cy="-4" r="3" fill="#42A5F5"/><circle cx="15" cy="-4" r="3" fill="#66BB6A"/></g>';
      case "chef": return '<g transform="translate(100 56)"><circle cx="-16" cy="-22" r="13" fill="#fff" stroke="#E0E0E0" stroke-width="2"/><circle cx="16" cy="-22" r="13" fill="#fff" stroke="#E0E0E0" stroke-width="2"/><circle cx="0" cy="-30" r="15" fill="#fff" stroke="#E0E0E0" stroke-width="2"/><rect x="-22" y="-16" width="44" height="18" rx="3" fill="#fff" stroke="#E0E0E0" stroke-width="2"/><rect x="-20" y="-20" width="40" height="8" fill="#fff"/></g>';
      case "santa": return '<g transform="translate(100 58)"><path d="M-32 0 L8 -44 Q30 -42 40 -14 L28 0 Z" fill="#E53935"/><rect x="-38" y="-7" width="76" height="13" rx="6.5" fill="#fff"/><circle cx="41" cy="-13" r="8" fill="#fff"/></g>';
      case "pirate": return '<g transform="translate(100 56)"><path d="M-50 2 Q-32 -10 -26 -30 Q0 -46 26 -30 Q32 -10 50 2 Q0 -8 -50 2 Z" fill="#212121"/><path d="M-44 -2 Q0 -12 44 -2" stroke="#FFD54F" stroke-width="2.5" fill="none"/><circle cy="-22" r="7" fill="#fff"/><path d="M-4 -26 l8 8 M4 -26 l-8 8" stroke="#212121" stroke-width="2"/></g>';
      case "wizard": return '<g transform="translate(100 58)"><ellipse rx="40" ry="7" fill="#4527A0"/><path d="M-26 -2 Q-4 -30 10 -66 Q14 -36 26 -2 Z" fill="#5E35B1"/><path d="M-22 -6 Q0 -12 22 -6" stroke="#FFD54F" stroke-width="4" fill="none"/><path d="M-4.0 -32.0 L-2.5 -28.1 L1.7 -27.9 L-1.5 -25.2 L-0.5 -21.1 L-4.0 -23.4 L-7.5 -21.1 L-6.5 -25.2 L-9.7 -27.9 L-5.5 -28.1 Z" fill="#FFF59D"/><path d="M8.0 -48.5 L9.2 -45.6 L12.3 -45.4 L9.9 -43.4 L10.6 -40.4 L8.0 -42.0 L5.4 -40.4 L6.1 -43.4 L3.7 -45.4 L6.8 -45.6 Z" fill="#FFF59D"/></g>';
      case "grad": return '<g transform="translate(100 54)"><path d="M-26 0 v-10 h52 v10 Q0 8 -26 0 Z" fill="#263238"/><path d="M0 -26 L-48 -13 L0 0 L48 -13 Z" fill="#37474F"/><circle cy="-13" r="3" fill="#FFD54F"/><path d="M0 -13 L32 -6 v18" stroke="#FFD54F" stroke-width="2.5" fill="none"/><path d="M28 12 h8 l-2 10 h-4 Z" fill="#FFD54F"/></g>';
      case "goldgrad": return '<g transform="translate(100 54)"><path d="M-26 0 v-10 h52 v10 Q0 8 -26 0 Z" fill="#F9A825"/><path d="M0 -26 L-48 -13 L0 0 L48 -13 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><circle cy="-13" r="3" fill="#E53935"/><path d="M0 -13 L32 -6 v18" stroke="#E53935" stroke-width="2.5" fill="none"/><path d="M28 12 h8 l-2 10 h-4 Z" fill="#E53935"/></g>';
      case "lion": return '<g transform="translate(100 60)"><path d="M-46 6 Q-50 -42 0 -46 Q50 -42 46 6 Z" fill="#E53935" stroke="#FFD54F" stroke-width="3"/><path d="M-46 4 q-10 -8 -6 -20 M46 4 q10 -8 6 -20 M-40 -18 q-10 -6 -6 -18 M40 -18 q10 -6 6 -18" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="-17" cy="-24" r="10" fill="#fff" stroke="#212121" stroke-width="2"/><circle cx="17" cy="-24" r="10" fill="#fff" stroke="#212121" stroke-width="2"/><circle cx="-15" cy="-24" r="4.5" fill="#212121"/><circle cx="19" cy="-24" r="4.5" fill="#212121"/><path d="M-26 -38 q8 -6 16 0 M10 -38 q8 -6 16 0" stroke="#212121" stroke-width="3" fill="none"/><path d="M-8 -6 h16" stroke="#FFD54F" stroke-width="3"/><path d="M0 -46 v-8" stroke="#FFD54F" stroke-width="4"/><circle cy="-58" r="6" fill="#FFD54F"/></g>';
      case "antlers": return '<g stroke="#8D6E63" stroke-width="5" fill="none" stroke-linecap="round"><path d="M78 60 Q72 40 60 28 M70 46 L56 46 M64 36 L66 22"/><path d="M122 60 Q128 40 140 28 M130 46 L144 46 M136 36 L134 22"/></g>';
      case "radar": return '<g transform="translate(100 54)"><path d="M0 0 V-18" stroke="#546E7A" stroke-width="4"/><path d="M-20 -22 Q0 -46 20 -22 Q0 -30 -20 -22 Z" fill="#CFD8DC" stroke="#78909C" stroke-width="2"/><circle class="ip-ant" cy="-30" r="3.5" fill="#E53935"/></g>';
      case "siren": return '<g transform="translate(100 56)"><rect x="-15" y="-6" width="30" height="8" rx="2" fill="#455A64"/><path class="ip-flame" d="M-11 -6 Q-11 -28 0 -28 Q11 -28 11 -6 Z" fill="#E53935"/><path d="M-4 -21 q-3 6 0 12" stroke="#FFCDD2" stroke-width="2.5" fill="none"/></g>';
      case "headlamp": return '<g><rect x="56" y="62" width="88" height="8" rx="4" fill="#37474F"/><rect x="88" y="54" width="24" height="18" rx="4" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><circle cx="100" cy="63" r="5.5" fill="#FFF9C4"/></g>';
      case "vfin": return '<g transform="translate(100 58)"><path d="M0 0 L-40 -36 L-16 -4 Z M0 0 L40 -36 L16 -4 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="2" stroke-linejoin="round"/><circle r="6" fill="#E53935" stroke="#B71C1C" stroke-width="2"/></g>';
      case "cannon": return '<g transform="translate(100 56)"><rect x="-17" y="-15" width="34" height="15" rx="5" fill="#546E7A"/><rect x="10" y="-12" width="36" height="7" rx="3" fill="#37474F"/><circle cx="-5" cy="-7.5" r="3" fill="#90A4AE"/></g>';
      case "helmet": return '<g transform="translate(100 58)"><path d="M-40 4 Q-40 -38 0 -38 Q40 -38 40 4 Z" fill="#FFCA28"/><rect x="-46" y="0" width="92" height="9" rx="4.5" fill="#FFB300"/><rect x="-6" y="-38" width="12" height="38" fill="#FFD54F"/><text x="0" y="-12" text-anchor="middle" font-size="12" font-weight="900" fill="#6D4C00" font-family="monospace">IoT</text></g>';
    }
    return "";
  }
  function neck(id){
    switch(id){
      case "bow": return '<g transform="translate(100 142)"><path d="M0 0 L-18 -10 L-18 10 Z M0 0 L18 -10 L18 10 Z" fill="#E91E63"/><circle r="5" fill="#AD1457"/></g>';
      case "scarf": return '<g transform="translate(100 140)"><path d="M-36 -4 Q0 12 36 -4 L36 6 Q0 22 -36 6 Z" fill="#43A047"/><path d="M14 8 l6 28 l12 -4 l-6 -26 Z" fill="#2E7D32"/><path d="M-30 0 h8 M-14 5 h8 M2 6 h8 M18 3 h8" stroke="#A5D6A7" stroke-width="3"/></g>';
      case "tie": return '<g transform="translate(100 138)"><path d="M-8 -4 h16 l-4 8 h-8 Z" fill="#C62828"/><path d="M-4 4 h8 l6 26 l-10 10 l-10 -10 Z" fill="#E53935"/><path d="M-6 14 l12 -4 M-7 24 l14 -4" stroke="#FFCDD2" stroke-width="2"/></g>';
      case "chip": return '<g transform="translate(100 138)"><path d="M-30 -4 Q0 10 30 -4" stroke="#90A4AE" stroke-width="2.5" fill="none"/><rect x="-11" y="5" width="22" height="16" rx="2" fill="#00838F"/><path d="M-7 5 v-3 M-2 5 v-3 M3 5 v-3 M8 5 v-3 M-7 21 v3 M-2 21 v3 M3 21 v3 M8 21 v3" stroke="#B0BEC5" stroke-width="2"/><circle cx="6" cy="10" r="2" fill="#7CFFB2"/></g>';
      case "pearls": return '<g><circle cx="70.0" cy="137.2" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="77.0" cy="140.8" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="84.0" cy="143.5" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="91.0" cy="145.2" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="98.0" cy="146.0" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="105.0" cy="145.8" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="112.0" cy="144.6" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="119.0" cy="142.5" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/><circle cx="126.0" cy="139.4" r="4.2" fill="#FAFAFA" stroke="#CFD8DC" stroke-width="1.2"/></g>';
      case "medal": return '<g transform="translate(100 134)"><path d="M-16 -4 L-4 18 M16 -4 L4 18" stroke="#1E88E5" stroke-width="7"/><circle cy="24" r="11" fill="#FFD54F" stroke="#F9A825" stroke-width="2.5"/><text y="28" text-anchor="middle" font-size="11" font-weight="900" fill="#8D6E00" font-family="sans-serif">1</text></g>';
      case "toolbelt": return '<g><path d="M62 156 Q100 170 138 156 L138 166 Q100 180 62 166 Z" fill="#6D4C41"/><rect x="92" y="159" width="16" height="12" rx="2" fill="#FFD54F" stroke="#F9A825" stroke-width="1.5"/><path d="M70 163 l-4 16 M77 165 l1 14" stroke="#90A4AE" stroke-width="3" stroke-linecap="round"/><rect x="118" y="163" width="9" height="14" rx="2" fill="#E53935"/></g>';
      case "mentor": return '<g transform="translate(100 138)"><path d="M-30 -4 Q0 10 30 -4" stroke="#43A047" stroke-width="3" fill="none"/><circle cy="15" r="12" fill="#66BB6A" stroke="#2E7D32" stroke-width="2.5"/><text y="20" text-anchor="middle" font-size="13" font-weight="900" fill="#fff" font-family="sans-serif">师</text></g>';
      case "garland": return '<g><circle cx="70.0" cy="137.3" r="5.2" fill="#FF9800" stroke="#E65100" stroke-width="1"/><circle cx="76.0" cy="140.8" r="5.2" fill="#FFC107" stroke="#E65100" stroke-width="1"/><circle cx="82.0" cy="143.5" r="5.2" fill="#FF9800" stroke="#E65100" stroke-width="1"/><circle cx="88.0" cy="145.5" r="5.2" fill="#FFC107" stroke="#E65100" stroke-width="1"/><circle cx="94.0" cy="146.6" r="5.2" fill="#FF9800" stroke="#E65100" stroke-width="1"/><circle cx="100.0" cy="147.0" r="5.2" fill="#FFC107" stroke="#E65100" stroke-width="1"/><circle cx="106.0" cy="146.6" r="5.2" fill="#FF9800" stroke="#E65100" stroke-width="1"/><circle cx="112.0" cy="145.5" r="5.2" fill="#FFC107" stroke="#E65100" stroke-width="1"/><circle cx="118.0" cy="143.5" r="5.2" fill="#FF9800" stroke="#E65100" stroke-width="1"/><circle cx="124.0" cy="140.8" r="5.2" fill="#FFC107" stroke="#E65100" stroke-width="1"/><circle cx="130.0" cy="137.3" r="5.2" fill="#FF9800" stroke="#E65100" stroke-width="1"/></g>';
      case "ledbar": var cl=["#FF5252","#FFD740","#69F0AE","#40C4FF","#E040FB","#FF5252","#FFD740"], ys=[139,142,144,145,144,142,139];
        return '<g><path d="M66 137 Q100 152 134 137" stroke="#263238" stroke-width="7" fill="none" stroke-linecap="round"/>'+[72,81,90,100,110,119,128].map(function(x,i){ return '<circle class="ip-ant" style="animation-delay:'+(i*.15)+'s" cx="'+x+'" cy="'+ys[i]+'" r="2.8" fill="'+cl[i]+'"/>'; }).join('')+'</g>';
      case "gear": return '<g transform="translate(100 146)"><circle r="11" fill="#90A4AE" stroke="#546E7A" stroke-width="5" stroke-dasharray="4 3"/><circle r="4.5" fill="#455A64"/></g>';
      case "core": return '<g transform="translate(100 150)"><circle r="12" fill="#0D47A1" stroke="#90CAF9" stroke-width="3"/><circle class="ip-flame" r="6" fill="#40C4FF"/></g>';
      case "b_diamond": return '<g transform="translate(100 136)"><path d="M-22 -4 L-6 16 M22 -4 L6 16" stroke="#7E57C2" stroke-width="6"/><path d="M0 12 L12 22 L0 40 L-12 22 Z" fill="#B3E5FC" stroke="#0288D1" stroke-width="2.5" stroke-linejoin="round"/><path d="M-12 22 H12 M0 12 L-5 22 L0 40 L5 22 Z" stroke="#0288D1" stroke-width="1.2" fill="rgba(255,255,255,.35)"/><circle class="ip-ant" cx="5" cy="18" r="1.8" fill="#fff"/></g>';
      case "bell": return '<g transform="translate(100 140)"><path d="M-34 -4 Q0 10 34 -4" stroke="#E53935" stroke-width="7" fill="none" stroke-linecap="round"/><circle cy="10" r="8" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><path d="M-3 12 h6" stroke="#8D6E00" stroke-width="2"/></g>';
    }
    return "";
  }
  function face(id){
    if(id==="mustache") return '<path d="M100 119 q-8 -7 -18 -3 q-8 4 -14 -2 q6 12 18 10 q10 -2 14 -6 q4 4 14 6 q12 2 18 -10 q-6 6 -14 2 q-10 -4 -18 3 Z" fill="#4E342E"/>';
    if(id==="eyepatch") return '<g><path d="M58 80 L142 112" stroke="#212121" stroke-width="3"/><ellipse cx="118" cy="100" rx="14" ry="12" fill="#212121"/></g>';
    if(id==="stars") return '<g><path d="M82.0 84.0 L86.1 93.3 L96.3 94.4 L88.7 101.2 L90.8 111.1 L82.0 106.0 L73.2 111.1 L75.3 101.2 L67.7 94.4 L77.9 93.3 Z" fill="rgba(240,98,146,.55)" stroke="#D81B60" stroke-width="3" stroke-linejoin="round"/><path d="M118.0 84.0 L122.1 93.3 L132.3 94.4 L124.7 101.2 L126.8 111.1 L118.0 106.0 L109.2 111.1 L111.3 101.2 L103.7 94.4 L113.9 93.3 Z" fill="rgba(240,98,146,.55)" stroke="#D81B60" stroke-width="3" stroke-linejoin="round"/><path d="M95 98 h10" stroke="#D81B60" stroke-width="3"/></g>';
    if(id==="visor") return '<g><rect x="62" y="86" width="76" height="24" rx="9" fill="rgba(64,196,255,.45)" stroke="#0288D1" stroke-width="3"/><path d="M70 93 h18" stroke="#E1F5FE" stroke-width="2.5" stroke-linecap="round"/></g>';
    if(id==="laser") return '<g><circle cx="82" cy="99" r="6.5" fill="#FF1744"/><circle cx="118" cy="99" r="6.5" fill="#FF1744"/><path class="ip-flame" d="M118 99 L196 90 L196 108 Z" fill="rgba(255,23,68,.45)"/></g>';
    if(id==="armor") return '<g><path d="M64 108 Q100 128 136 108 L133 124 Q100 142 67 124 Z" fill="#78909C" stroke="#455A64" stroke-width="2"/><path d="M84 120 h32 M88 126 h24" stroke="#37474F" stroke-width="2.5" stroke-linecap="round"/></g>';
    if(id==="mono") return '<g><circle cx="118" cy="99" r="14" fill="rgba(255,82,82,.3)" stroke="#D32F2F" stroke-width="3"/><path d="M118 85 v28 M104 99 h28" stroke="#D32F2F" stroke-width="1.5"/><path d="M132 99 L148 88" stroke="#424242" stroke-width="3"/></g>';
    if(id==="glasses") return '<g fill="rgba(255,255,255,.25)" stroke="#5D4037" stroke-width="3.5"><circle cx="82" cy="99" r="13"/><circle cx="118" cy="99" r="13"/><path d="M95 99 h10" fill="none"/></g>';
    if(id==="shades") return '<g><path d="M66 90 h32 v10 q-2 12 -16 12 q-14 0 -16 -12 Z M102 90 h32 v10 q-2 12 -16 12 q-14 0 -16 -12 Z" fill="#212121"/><path d="M98 93 h4" stroke="#212121" stroke-width="4"/><path d="M72 94 l8 0" stroke="#fff" stroke-width="2" opacity=".5"/></g>';
    return "";
  }
  function toy(id){
    if(id==="balloon") return '<g transform="translate(170 146)"><path d="M0 15 q-5 12 2 26" stroke="#888" stroke-width="1.5" fill="none"/><g class="ip-toy"><ellipse rx="12" ry="15" fill="#EF5350"/><path d="M-2 14 h4 l-2 4 Z" fill="#C62828"/><ellipse cx="-4" cy="-6" rx="3" ry="5" fill="#fff" opacity=".5"/></g></g>';
    if(id==="duck") return '<g transform="translate(166 172)"><g class="ip-toy"><ellipse cy="4" rx="14" ry="9" fill="#FFD54F"/><circle cx="-6" cy="-8" r="8" fill="#FFD54F"/><path d="M-14 -8 l-7 2 l7 3 Z" fill="#FB8C00"/><circle cx="-8" cy="-10" r="1.6" fill="#333"/><path d="M2 2 q6 -4 10 2" stroke="#F9A825" stroke-width="2" fill="none"/></g></g>';
    if(id==="arduino") return '<g transform="translate(166 174) rotate(-8)"><g class="ip-toy"><rect x="-17" y="-12" width="34" height="24" rx="3" fill="#00979D"/><rect x="-14" y="-9" width="10" height="7" fill="#B0BEC5"/><rect x="-1" y="-2" width="12" height="7" fill="#263238"/><path d="M-14 9 h28" stroke="#fff" stroke-width="2" stroke-dasharray="2 2"/><circle cx="12" cy="-7" r="2" class="ip-ant" fill="#7CFFB2"/></g></g>';
    if(id==="trophy") return '<g transform="translate(166 172)"><g class="ip-toy"><path d="M-10 -14 h20 v8 q0 12 -10 14 q-10 -2 -10 -14 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><path d="M-10 -10 q-8 0 -6 8 q2 4 6 3 M10 -10 q8 0 6 8 q-2 4 -6 3" stroke="#F9A825" stroke-width="2" fill="none"/><rect x="-3" y="8" width="6" height="6" fill="#F9A825"/><rect x="-9" y="13" width="18" height="5" rx="1" fill="#8D6E63"/></g></g>';
    if(id==="angpow") return '<g transform="translate(166 172) rotate(-10)"><g class="ip-toy"><rect x="-11" y="-15" width="22" height="30" rx="2" fill="#E53935"/><path d="M-11 -15 L0 -5 L11 -15" fill="#C62828"/><circle cy="-4" r="5" fill="#FFD54F"/><text y="10" text-anchor="middle" font-size="9" font-weight="900" fill="#FFD54F" font-family="sans-serif">福</text></g></g>';
    if(id==="ketupat") return '<g transform="translate(166 172)"><g class="ip-toy"><path d="M0 -14 L14 0 L0 14 L-14 0 Z" fill="#8BC34A" stroke="#558B2F" stroke-width="2"/><path d="M-7 -7 L7 7 M7 -7 L-7 7 M-3.5 -10.5 L10.5 3.5 M3.5 -10.5 L-10.5 3.5" stroke="#DCE775" stroke-width="2"/><path d="M0 -14 q4 -8 10 -10" stroke="#558B2F" stroke-width="2" fill="none"/></g></g>';
    if(id==="wau") return '<g transform="translate(168 148)"><path d="M0 22 q-6 10 2 24" stroke="#888" stroke-width="1.5" fill="none"/><g class="ip-toy"><path d="M0 -18 Q14 -10 18 -2 Q8 0 0 4 Q-8 0 -18 -2 Q-14 -10 0 -18 Z" fill="#1E88E5"/><path d="M0 4 Q10 10 13 22 Q0 16 -13 22 Q-10 10 0 4 Z" fill="#E53935"/><path d="M0 -18 V22" stroke="#FFD54F" stroke-width="2"/><path d="M-12 -4 h24" stroke="#FFD54F" stroke-width="1.5"/></g></g>';
    if(id==="diya") return '<g transform="translate(166 178)"><path d="M-15 -2 Q0 13 15 -2 Q8 -5 0 -4 Q-8 -5 -15 -2 Z" fill="#D84315"/><path d="M-12 -2 h24" stroke="#FFAB91" stroke-width="2"/><path class="ip-flame" d="M8 -5 q-5 -8 0 -17 q5 9 0 17 Z" fill="#FFCA28"/></g>';
    if(id==="gift") return '<g transform="translate(166 172)"><g class="ip-toy"><rect x="-12" y="-7" width="24" height="20" rx="2" fill="#43A047"/><rect x="-14" y="-12" width="28" height="7" rx="2" fill="#2E7D32"/><path d="M0 -12 V13" stroke="#E53935" stroke-width="5"/><path d="M0 -12 q-10 -10 -12 -2 q4 4 12 2 q10 2 12 -2 q-2 -8 -12 2" fill="#E53935"/></g></g>';
    if(id==="wrench") return '<g transform="translate(168 174) rotate(-35)"><g class="ip-toy"><rect x="-2" y="-4" width="26" height="8" rx="3" fill="#90A4AE"/><circle cx="-6" r="9" fill="#90A4AE"/><rect x="-14" y="-3" width="8" height="6" fill="#ECEFF1"/></g></g>';
    if(id==="screwdriver") return '<g transform="translate(168 172) rotate(30)"><g class="ip-toy"><rect x="-4.5" y="-20" width="9" height="17" rx="3" fill="#E53935"/><rect x="-1.5" y="-3" width="3" height="20" fill="#B0BEC5"/></g></g>';
    if(id==="remote") return '<g transform="translate(168 174) rotate(-12)"><g class="ip-toy"><path d="M-10 -10 l-5 -12" stroke="#37474F" stroke-width="2"/><rect x="-17" y="-10" width="34" height="20" rx="8" fill="#37474F"/><circle cx="-7" r="4.5" fill="#90A4AE"/><circle cx="7" cy="-3" r="2.6" fill="#E53935"/><circle cx="11" cy="3" r="2.6" fill="#43A047"/></g></g>';
    if(id==="sat") return '<g transform="translate(170 146)"><g class="ip-toy"><rect x="-6" y="-6" width="12" height="12" fill="#B0BEC5" stroke="#546E7A"/><rect x="-25" y="-4" width="15" height="8" fill="#1A237E" stroke="#5C6BC0"/><rect x="10" y="-4" width="15" height="8" fill="#1A237E" stroke="#5C6BC0"/><path d="M0 6 v6" stroke="#546E7A" stroke-width="2"/><circle class="ip-ant" cy="13" r="3" fill="#E53935"/></g></g>';
    if(id==="ball") return '<g transform="translate(166 172)"><g class="ip-toy"><circle r="13" fill="#fff" stroke="#333" stroke-width="2"/><path d="M0 -6 l6 4 -2 7 h-8 l-2 -7 Z" fill="#333"/></g></g>';
    if(id==="yarn") return '<g transform="translate(166 172)"><g class="ip-toy"><circle r="13" fill="#EC407A"/><path d="M-10 -6 q10 8 20 0 M-12 2 q12 8 24 0 M-6 -12 q-2 12 6 24" stroke="#F8BBD0" stroke-width="2" fill="none"/></g><path d="M-12 6 q-14 10 -24 4" stroke="#EC407A" stroke-width="2" fill="none"/></g>';
    if(id==="b_sword") return '<g transform="translate(168 168) rotate(-28)"><g class="ip-toy"><rect x="-3" y="-44" width="6" height="40" rx="3" fill="#80DEEA" stroke="#00ACC1" stroke-width="1.5"/><rect x="-1" y="-42" width="2" height="34" fill="#E0F7FA"/><rect x="-11" y="-5" width="22" height="5" rx="2" fill="#FFD54F" stroke="#F9A825" stroke-width="1.5"/><rect x="-3" y="0" width="6" height="12" rx="2" fill="#5D4037"/><circle cy="14" r="3.5" fill="#E53935"/></g></g>';
    if(id==="bone") return '<g transform="translate(166 174) rotate(-20)"><g class="ip-toy"><rect x="-14" y="-4" width="28" height="8" rx="4" fill="#FFF8E1"/><circle cx="-14" cy="-4" r="5" fill="#FFF8E1"/><circle cx="-14" cy="4" r="5" fill="#FFF8E1"/><circle cx="14" cy="-4" r="5" fill="#FFF8E1"/><circle cx="14" cy="4" r="5" fill="#FFF8E1"/></g></g>';
    return "";
  }
  function back(id){
    switch(id){
      case "cape": return '<path d="M68 130 Q100 122 132 130 L148 188 Q100 198 52 188 Z" fill="#C62828"/><path d="M68 130 Q100 122 132 130 L134 138 Q100 130 66 138 Z" fill="#8E0000"/>';
      case "wings": return '<g class="ip-wing" fill="#fff" stroke="#BBDEFB" stroke-width="2"><path d="M66 138 Q28 104 22 134 Q22 150 40 152 Q30 160 48 162 Q58 164 66 156 Z"/><path d="M134 138 Q172 104 178 134 Q178 150 160 152 Q170 160 152 162 Q142 164 134 156 Z"/></g>';
      case "jetpack": return '<g><rect x="50" y="122" width="17" height="42" rx="8" fill="#90A4AE" stroke="#546E7A" stroke-width="2"/><rect x="133" y="122" width="17" height="42" rx="8" fill="#90A4AE" stroke="#546E7A" stroke-width="2"/><path class="ip-flame" d="M53 164 l5 16 l6 -16 Z M136 164 l5 16 l6 -16 Z" fill="#FF7043"/><path class="ip-flame" d="M56 164 l2 9 l3 -9 Z M139 164 l2 9 l3 -9 Z" fill="#FFEB3B"/></g>';
      case "solar": return '<g><path d="M66 130 L24 112 L18 150 L64 152 Z" fill="#1A237E" stroke="#90A4AE" stroke-width="2"/><path d="M134 130 L176 112 L182 150 L136 152 Z" fill="#1A237E" stroke="#90A4AE" stroke-width="2"/><path d="M44 122 L40 151 M24 131 L65 141 M156 122 L160 151 M176 131 L135 141" stroke="#5C6BC0" stroke-width="1.5"/></g>';
      case "arm": return '<g><path d="M134 140 L166 120 L176 96" stroke="#546E7A" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M170 92 l-8 -9 M182 92 l7 -10" stroke="#546E7A" stroke-width="5" stroke-linecap="round"/><circle cx="166" cy="120" r="5" fill="#FFB300"/></g>';
      case "jetwing": return '<g class="ip-wing"><path d="M66 134 L12 150 L20 161 L66 151 Z" fill="#B0BEC5" stroke="#546E7A" stroke-width="2"/><path d="M134 134 L188 150 L180 161 L134 151 Z" fill="#B0BEC5" stroke="#546E7A" stroke-width="2"/><path class="ip-flame" d="M16 159 l-11 6 l13 2 Z M184 159 l11 6 l-13 2 Z" fill="#FF7043"/></g>';
      case "plasma": return '<g><rect x="54" y="122" width="18" height="42" rx="8" fill="#4A148C" stroke="#CE93D8" stroke-width="2"/><rect x="128" y="122" width="18" height="42" rx="8" fill="#4A148C" stroke="#CE93D8" stroke-width="2"/><path class="ip-flame" d="M56 164 q7 28 14 0 Z M130 164 q7 28 14 0 Z" fill="#E040FB"/><path class="ip-flame" d="M59 164 q4 15 8 0 Z M133 164 q4 15 8 0 Z" fill="#fff"/></g>';
      case "b_flame": return '<g class="ip-wing"><path class="ip-flame" d="M62 172 Q30 150 44 112 Q50 128 58 124 Q50 96 74 76 Q72 100 84 106 Q88 84 100 70 Q112 84 116 106 Q128 100 126 76 Q150 96 142 124 Q150 128 156 112 Q170 150 138 172 Z" fill="#FF7043" opacity=".9"/><path d="M76 168 Q58 148 70 124 Q76 136 84 132 Q84 112 100 98 Q116 112 116 132 Q124 136 130 124 Q142 148 124 168 Z" fill="#FFCA28"/></g>';
      case "rainbow": var cs=["#EF5350","#FFA726","#FFEE58","#66BB6A","#42A5F5","#7E57C2"], g='';
        cs.forEach(function(c,i){ var r=34-i*4; g+='<path d="M66 146 Q'+(66-r*1.4)+' '+(146-r*1.6)+' '+(66-r*1.2)+' '+(146+r*0.2)+' Q'+(66-r*0.6)+' '+(160)+' 66 156 Z" fill="'+c+'"/><path d="M134 146 Q'+(134+r*1.4)+' '+(146-r*1.6)+' '+(134+r*1.2)+' '+(146+r*0.2)+' Q'+(134+r*0.6)+' '+(160)+' 134 156 Z" fill="'+c+'"/>'; });
        return '<g class="ip-wing">'+g+'</g>';
    }
    return "";
  }
  function ears(sp, m){
    var c=SP[sp], droop = m==="weak"||m==="hospital";
    if(sp==="dog") return '<g class="ip-earL"><path d="M62 62 Q38 66 40 108 Q58 104 70 76 Z" fill="'+c.dark+'" transform="'+(droop?'rotate(10 62 62)':'')+'"/></g><g class="ip-earR"><path d="M138 62 Q162 66 160 108 Q142 104 130 76 Z" fill="'+c.dark+'" transform="'+(droop?'rotate(-10 138 62)':'')+'"/></g>';
    if(sp==="cat") return '<g class="ip-earL"><path d="M58 78 L62 38 L92 60 Z" fill="'+c.main+'"/><path d="M64 70 L66 48 L84 61 Z" fill="#F8BBD0"/></g><g class="ip-earR"><path d="M142 78 L138 38 L108 60 Z" fill="'+c.main+'"/><path d="M136 70 L134 48 L116 61 Z" fill="#F8BBD0"/></g>';
    if(sp==="rabbit") return '<g class="ip-earL"><g transform="'+(droop?'rotate(-40 84 60)':'')+'"><ellipse cx="80" cy="30" rx="12" ry="34" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="2"/><ellipse cx="80" cy="32" rx="6" ry="24" fill="'+c.inner+'"/></g></g><g class="ip-earR"><g transform="'+(droop?'rotate(40 116 60)':'')+'"><ellipse cx="120" cy="30" rx="12" ry="34" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="2"/><ellipse cx="120" cy="32" rx="6" ry="24" fill="'+c.inner+'"/></g></g>';
    return '<g><path d="M100 50 V30" stroke="'+c.dark+'" stroke-width="4"/><circle class="ip-ant" cx="100" cy="26" r="7" fill="#FF7043"/><rect x="52" y="86" width="10" height="24" rx="4" fill="'+c.dark+'"/><rect x="138" y="86" width="10" height="24" rx="4" fill="'+c.dark+'"/></g>';
  }
  function tail(sp){
    var c=SP[sp];
    if(sp==="dog") return '<g transform="translate(132 150)"><g class="ip-wag"><path d="M0 0 Q20 -6 22 -30" stroke="'+c.main+'" stroke-width="11" fill="none" stroke-linecap="round"/><circle cx="22" cy="-30" r="6" fill="'+c.light+'"/></g></g>';
    if(sp==="cat") return '<g transform="translate(132 160)"><g class="ip-wag"><path d="M0 0 Q30 0 26 -30 Q24 -48 36 -54" stroke="'+c.main+'" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M28 -40 l8 -4 M26 -24 l9 -1" stroke="'+c.dark+'" stroke-width="4"/></g></g>';
    if(sp==="rabbit") return '<g transform="translate(134 166)"><g class="ip-wag"><circle r="11" fill="#fff" stroke="'+c.dark+'" stroke-width="2"/></g></g>';
    return '<g transform="translate(134 160)"><g class="ip-wag"><path d="M0 0 q14 -4 16 -18" stroke="'+c.dark+'" stroke-width="4" fill="none"/><circle cx="16" cy="-20" r="5" fill="#FF7043"/></g></g>';
  }
  // V9.4 Boss 战「战斗脸」（林伟航用 Gemini 画）：每种宠物画 s0、s2、s4，s1 借 s2、s3 借 s4；14 种全部画齐（2026-12-23）；缺图时退回一般图
  var FIGHT = {s0:"dog cat rabbit fox penguin owl robot mechdog tank drone mecha mechdino mechcrab orb", s2:"dog cat rabbit fox penguin owl robot mechdog tank drone mecha mechdino mechcrab orb", s4:"dog cat rabbit fox penguin owl robot mechdog tank drone mecha mechdino mechcrab orb"};
  function fightSrc(sp, st){
    var order = st<=0 ? [0] : st<=2 ? [2] : [4];
    for(var i=0;i<order.length;i++){ if((" "+FIGHT["s"+order[i]]+" ").indexOf(" "+sp+" ")>=0) return "assets/isometric/evolution/fight/s"+order[i]+"/"+sp+".webp"; }
    return null;
  }
  function svg(pet, opt){
    injectCSS(); opt = opt || {};
    if(pet && opt.mood==="fight" && SP[pet.species]){
      var fs = Math.max(0, Math.min(4, pet.stage!=null ? Number(pet.stage)||0 : stageOf(pet.xp||0))), src = fightSrc(pet.species, fs), fz = opt.size||200;
      if(src) return '<svg class="ipet m-fight ipet-img" viewBox="0 0 192 192" width="'+fz+'" height="'+fz+'" aria-hidden="true"><image href="'+src+'" width="192" height="192" onerror="this.setAttribute(\'href\',\'assets/isometric/evolution/s'+fs+'/'+pet.species+'.webp\')"/></svg>';
      if(!SP[pet.species].img) return '<svg class="ipet m-fight ipet-img" viewBox="0 0 192 192" width="'+fz+'" height="'+fz+'" aria-hidden="true"><image href="assets/isometric/evolution/s'+fs+'/'+pet.species+'.webp" width="192" height="192"/></svg>';
    }
    if(pet && SP[pet.species] && SP[pet.species].img){
      var s2 = opt.stage!==undefined ? opt.stage : (pet.stage!=null ? Number(pet.stage)||0 : stageOf(pet.xp||0)), z = opt.size||200;
      s2 = Math.max(0, Math.min(4, s2));
      return '<svg class="ipet m-'+(opt.mood||moodOf(pet))+'" viewBox="0 0 192 192" width="'+z+'" height="'+z+'" aria-hidden="true"><image href="assets/isometric/evolution/s'+s2+'/'+pet.species+'.webp" width="192" height="192"'+(moodOf(pet)==='weak'||moodOf(pet)==='hospital'?' style="filter:saturate(.5)"':'')+'/></svg>';
    }
    var sp = SP[pet && pet.species] ? pet.species : "dog", c = SP[sp];
    var m = opt.mood || moodOf(pet), st = opt.stage!==undefined ? opt.stage : stageOf((pet && pet.xp) || 0);
    var sc = [0.72,0.8,0.88,0.95,1][st] || 1, w = (pet && pet.wear) || {};
    var hatId = w.hat || (st>=4 && !w.hat && opt.autoHelmet!==false ? "" : "");
    var head, body, nose = "";
    var bot = !!c.bot;
    body = bot ? botBody(sp, c) : '<g class="ip-breathe"><ellipse cx="100" cy="150" rx="40" ry="33" fill="'+c.main+'"/>'+
      (sp==="robot" ? '<rect x="80" y="138" width="40" height="26" rx="6" fill="'+c.light+'"/><circle cx="92" cy="151" r="4" fill="#FF7043"/><circle cx="108" cy="151" r="4" fill="#66BB6A"/>' : '<ellipse cx="100" cy="158" rx="24" ry="20" fill="'+c.light+'"/>')+
      '<ellipse cx="76" cy="156" rx="10" ry="13" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="1.5" opacity=".95"/><ellipse cx="124" cy="156" rx="10" ry="13" fill="'+c.main+'" stroke="'+c.dark+'" stroke-width="1.5" opacity=".95"/>'+
      '<ellipse cx="80" cy="180" rx="14" ry="8" fill="'+c.light+'" stroke="'+c.dark+'" stroke-width="1.5"/><ellipse cx="120" cy="180" rx="14" ry="8" fill="'+c.light+'" stroke="'+c.dark+'" stroke-width="1.5"/></g>';
    if(bot){
      head = botHead(sp, c, m);
    } else {
      head = '<circle cx="100" cy="98" r="46" fill="'+c.main+'"/>'+
        (sp==="dog" ? '<ellipse cx="124" cy="80" rx="14" ry="11" fill="'+c.dark+'" opacity=".55"/>' : "")+
        (sp==="cat" ? '<path d="M92 56 l4 12 M100 54 v14 M108 56 l-4 12" stroke="'+c.dark+'" stroke-width="3.5" stroke-linecap="round"/>' : "")+
        '<ellipse cx="100" cy="116" rx="24" ry="17" fill="'+c.light+'"/>'+eyes(m, sp)+
        (m==="fight" ? "" : '<circle cx="66" cy="114" r="7" fill="#FF8A80" opacity=".5"/><circle cx="134" cy="114" r="7" fill="#FF8A80" opacity=".5"/>');
      if(sp==="dog") nose = '<ellipse cx="100" cy="110" rx="8" ry="6" fill="'+c.nose+'"/><circle cx="102" cy="108" r="2" fill="#fff" opacity=".6"/>';
      else nose = '<path d="M95 109 h10 l-5 6 Z" fill="'+c.nose+'"/>';
      nose += m==="smug" ? '<path d="M100 115 v3 M92 121 q10 4 18 -4" stroke="#5D4037" stroke-width="2.5" fill="none" stroke-linecap="round"/>' : m==="fight" ? '<path d="M100 115 v3 M89 124 q11 -7 22 0" stroke="#5D4037" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M93 121.5 l2.5 5 l2.5 -4.2 Z" fill="#fff" stroke="#5D4037" stroke-width="1"/>' : (m==="weak"||m==="hospital") ? '<path d="M92 124 q8 -5 16 0" stroke="#5D4037" stroke-width="2.5" fill="none" stroke-linecap="round"/>' :
        '<path d="M100 115 v3 M100 118 q-6 7 -11 2 M100 118 q6 7 11 2" stroke="#5D4037" stroke-width="2.5" fill="none" stroke-linecap="round"/>'+(m==="happy" ? '<path d="M95 121 q5 12 10 0 Z" fill="#FF7B93"/>' : "");
      if(sp==="cat") nose += '<path d="M62 112 h-18 M62 118 l-17 4 M138 112 h18 M138 118 l17 4" stroke="'+c.dark+'" stroke-width="2" stroke-linecap="round"/>';
      if(sp==="rabbit") nose += '<rect x="95" y="121" width="10" height="7" rx="2" fill="#fff" stroke="#D8CFC2"/>';
    }
    var extra = "";
    if(m==="hospital") extra += '<g transform="translate(100 64)"><rect x="-34" y="-8" width="68" height="14" rx="6" fill="#fff" stroke="#E0E0E0"/><path d="M-4 -5 h8 M0 -9 v8" stroke="#E53935" stroke-width="3"/></g>';
    if(m==="weak") extra += '<g transform="translate(146 70)"><path class="ip-sweat" d="M0 0 q-6 10 0 14 q6 -4 0 -14" fill="#81D4FA"/></g>';
    if(m==="hospital"||opt.sleep) extra += '<g font-family="sans-serif" font-weight="900" fill="#7986CB"><text class="ip-z" x="146" y="56" font-size="16">z</text><text class="ip-z ip-z2" x="154" y="44" font-size="20">Z</text></g>';
    var headY = (m==="weak"||m==="hospital") ? 8 : 0;
    // 亲密度 Lv10：金色光环
    if(pet && pet.bond_lv>=10 && opt.halo!==false && m!=="hospital") extra += '<g class="ip-halo"><ellipse cx="100" cy="'+(bot?34:40)+'" rx="30" ry="7" fill="none" stroke="#FFD54F" stroke-width="5"/><ellipse cx="100" cy="'+(bot?34:40)+'" rx="30" ry="7" fill="none" stroke="#FFF59D" stroke-width="1.5"/></g>';
    var badge = st>=4 && !bot ? '<g transform="translate(84 150)"><circle r="8" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><text y="4" text-anchor="middle" font-size="9" font-weight="900" fill="#6D4C00" font-family="sans-serif">&#9733;</text></g>' : "";
    var inner = '<ellipse cx="100" cy="186" rx="'+(46*sc)+'" ry="7" fill="#000" opacity=".14"/>'+
      '<g class="ip-all"><g transform="translate(100 186) scale('+sc+') translate(-100 -186)">'+(bot?botTail(sp,c):tail(sp))+body+badge+
      '<g transform="translate(0 '+headY+')"><g class="ip-bob">'+(bot?botEars(sp,c):ears(sp,m))+head+nose+face(w.face)+(m==="hospital"?"":hat(w.hat))+extra+'</g></g>'+neck(w.neck)+'</g></g>'+toy(w.toy);
    var size = opt.size || 200;
    return '<svg class="ipet m-'+m+(opt.cls?' '+opt.cls:'')+'" viewBox="0 0 200 200" width="'+size+'" height="'+size+'" role="img" aria-label="'+((pet&&pet.name)||c.nm)+'">'+inner+'</svg>';
  }
  function accessory(slot,id){ var f={hat:hat,neck:neck,face:face,back:back,toy:toy}; return Object.prototype.hasOwnProperty.call(f,slot)&&typeof id==="string"?f[slot](id):""; }
  window.IOTPET = {accessory:accessory,SP:SP, ITEMS:ITEMS, STAGES:STAGES, stageOf:stageOf, moodOf:moodOf, svg:svg, isBot:isBot, famOf:famOf, stageName:stageName, spName:spName};
})();
