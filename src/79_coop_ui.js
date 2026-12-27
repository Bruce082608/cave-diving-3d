// 网页和 Windows 共用组队界面，离线 HTML 保持单机菜单。
// 首页是联机大厅：持续刷新公开房间，也能自建房间或凭加入码进私密房间。
const CoopUI = (() => {
  let api, status, modal, busy=false, lobbyRooms=[], lobbyError='', lobbySig='', isPublic=true, palau=null, palauTimer=0, askingPalau=false;
  // 网页版：服务器上的在线人数（含自己），以及本房间全服邀请的冷却
  let online=null, inviteUntil=0, inviteRoom='', inviteTimer=0, inviteState='';
  const NICK_KEY='wuguang_coop_name_v1', PUBLIC_KEY='wuguang_coop_public_v1';
  const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
  const roomsReady=()=>status?.roomsReady===true;
  const colors=['#ffb83e','#46e0cd','#ff7150','#89aaff'];
  const launchHint='当前窗口不支持联机。请关闭当前窗口，解压完整 Windows 版，再从 win-x64 文件夹内启动 CaveDive.exe。';
  function mount(session,info) {
    api=session; status=info;
    const style=document.createElement('style');
    style.textContent=`
    #coopDialog{--edge:var(--hair3);--rule:var(--hair2);margin:auto;color:var(--line);border:0;
      width:min(1220px,98vw, max(960px,145dvh));height:min(780px,96vh);height:min(780px,96dvh);max-width:none;max-height:none;padding:0;
      box-sizing:border-box;background:var(--prop-expedition) center/100% 100% no-repeat;
      filter:drop-shadow(0 20px 28px #000a);user-select:text;overflow-wrap:anywhere}
    #coopDialog::backdrop{background:linear-gradient(#04141955,#02090ecc),var(--prop-desk) center/cover}
    body.touch #coopDialog,body.touch #coopDialog *{touch-action:pan-y}
    #coopFace{position:absolute;inset:8.05% 7.7%;padding:2.7% 4%;overflow:auto;scrollbar-width:thin;scrollbar-color:#74ad9d66 transparent;
      display:flex;flex-direction:column;box-sizing:border-box;
      background:linear-gradient(127deg,#06171cdd,#051419ed 62%,#112a30cb)}
    #coopDialog .bookHead{display:flex;align-items:center;justify-content:space-between;gap:12px;
      padding-bottom:12px;border-bottom:1px solid var(--rule)}
    #coopDialog .bookHead>div{display:flex;align-items:baseline;gap:12px;min-width:0}
    #coopDialog #coopSub{color:var(--silt);font:13px var(--f-sans);letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    /* 面板只能缩到最小内容高度，再矮就让整块面板滚动，不让底部按钮压住内容 */
    #coopHome{display:flex;flex-direction:column;gap:12px;margin-top:12px;flex:1 1 auto}
    #coopDialog .lobbyMe{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--silt);letter-spacing:.06em}
    #coopDialog .lobbyMe input{flex:0 1 220px;padding:7px 10px}
    #coopLobby{display:flex;flex-direction:column;flex:1 1 auto;min-height:270px;border:1px solid var(--rule);border-radius:4px;background:#00100f70}
    #coopDialog .lobbyHead{display:flex;align-items:center;gap:12px;padding:8px 10px;border-bottom:1px solid var(--rule);flex-wrap:wrap}
    #coopDialog h3{margin:0;font:600 15px/1.4 var(--f-serif);letter-spacing:.1em;color:var(--line)}
    #lobbyScan{display:flex;align-items:center;gap:8px;font-size:12px;color:#a3cec5;white-space:nowrap;letter-spacing:.05em}
    #lobbyScan i{position:relative;width:7px;height:7px;border-radius:50%;background:#46e0cd;flex:none}
    #lobbyScan i::after{content:'';position:absolute;inset:-1px;border-radius:50%;border:1px solid #46e0cd;animation:coopSonar 1.8s ease-out infinite}
    #lobbyScan.off{color:#ffbb90}#lobbyScan.off i{background:#ffbb90}#lobbyScan.off i::after{animation:none;opacity:0}
    @keyframes coopSonar{from{transform:scale(1);opacity:.9}to{transform:scale(3.4);opacity:0}}
    #coopDialog #lobbyFilter{margin-left:auto;flex:0 1 210px;padding:6px 10px;font:13px var(--f-sans)}
    #lobbyList{list-style:none;margin:0;padding:8px;overflow:auto;flex:1 1 auto;min-height:0;contain:size;scrollbar-width:thin;scrollbar-color:#74ad9d66 transparent;
      display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:8px;align-content:start}
    #coopDialog #lobbyList button{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'name act' 'meta act' 'seats act';
      align-items:center;gap:3px 8px;width:100%;text-align:left;background:linear-gradient(110deg,#17413f99,#082326aa);
      border:1px solid #679e935c;border-radius:6px;padding:7px 12px;color:var(--line)}
    #coopDialog #lobbyList button:hover:enabled,#coopDialog #lobbyList button:focus-visible{background:#28686070;border-color:#74cdb9}
    #coopDialog #lobbyList button:disabled{opacity:.62}
    #coopDialog #lobbyList .sharedWorld{background:#15413d;border-color:#67cdb6}
    #lobbyList .sharedWorld .rName{color:#94ffee;letter-spacing:.05em}
    #lobbyList .sharedWorld .rSeats{margin:0;color:#caeee3}
    #lobbyList .rName{grid-area:name;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #lobbyList .rMeta{grid-area:meta;font-size:12px;color:var(--silt);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #lobbyList .rSeats{grid-area:seats;display:flex;gap:4px;align-items:center;font:12px var(--f-num);color:#bde2d7}
    #lobbyList .rSeats span{margin-left:4px}
    #lobbyList .rSeats i{width:9px;height:9px;border-radius:2px;border:1px solid #659d93aa}
    #lobbyList .rSeats i.on:nth-child(1){background:#ffb83e;border-color:#ffb83e}#lobbyList .rSeats i.on:nth-child(2){background:#46e0cd;border-color:#46e0cd}
    #lobbyList .rSeats i.on:nth-child(3){background:#ff7150;border-color:#ff7150}#lobbyList .rSeats i.on:nth-child(4){background:#89aaff;border-color:#89aaff}
    #lobbyList .rAct{grid-area:act;text-align:center;white-space:nowrap;font-weight:500;font-size:13px;color:var(--beam);padding:5px 9px;border:1px solid currentColor;border-radius:4px}
    #lobbyList button:disabled .rAct{color:var(--silt);border-color:transparent}
    #lobbyList li.note{grid-column:1/-1;padding:10px 6px;font-size:13px;color:var(--silt);letter-spacing:.04em}
    body.touch #coopFace{overscroll-behavior:contain}
    body.touch #coopHome,body.touch #coopRoom{flex:none}
    body.touch #coopLobby{min-height:0}
    body.touch #lobbyList{contain:none;max-height:max(210px,48dvh)}
    @media(max-width:700px){
      #coopDialog .bookHead>div{display:block}
      #coopDialog #coopSub{display:block;margin-top:4px}
      #coopDialog #lobbyFilter{flex-basis:100%}
      #coopDialog .lobbyHead{gap:7px}
      #coopDialog .lobbyMe input{flex:1;min-width:0}
      #coopDialog #coopCount{flex:none}
      #coopDialog input{font-size:16px}
    }
    #coopDialog .lobbyCols{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:12px}
    #coopDialog .lobbyCard{margin:0;padding:10px 12px;border:1px solid var(--rule);border-radius:4px;display:flex;flex-direction:column;gap:8px;background:#07171d88}
    #coopCreateForm .createHead,#coopCreateForm .createHead label{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px}
    #coopCapacity{color:var(--line);background:#07161a;border:1px solid var(--edge);border-radius:4px;padding:5px 8px;font:15px var(--f-num);cursor:pointer}
    #coopDialog .lobbyCard p{margin:0;font-size:12px;line-height:1.55}
    #coopDialog .lobbyCard .deck{margin:0}
    #coopDialog .seg{display:flex;flex:none;border:1px solid var(--edge);border-radius:4px;overflow:hidden}
    #coopDialog .seg button{flex:none;border:0;border-radius:0;min-height:0;padding:6px 14px;background:transparent;color:var(--silt)}
    #coopDialog .seg button[aria-pressed="true"]{background:#46e0cd2e;color:var(--line)}
    #coopRoom{display:flex;flex-direction:column;gap:10px;margin-top:12px;flex:1 1 auto}
    #coopDialog .roomBar{display:flex;align-items:center;gap:10px}
    #coopDialog .roomBar .deck{margin:0;flex:1 1 auto}
    #coopDialog .roomBar #coopCopy,#coopDialog .roomBar #coopInvite{flex:0 0 auto;padding-inline:20px}
    #coopDialog .roomCols{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:18px;flex:1 1 auto;min-height:0}
    #coopChatSlot{display:flex;flex-direction:column;min-height:190px}
    #coopDialog .roomSide{display:flex;flex-direction:column;min-height:0;overflow:auto}
    #coopNotes{border-top:1px solid var(--rule);margin-top:6px;padding-top:4px}
    #coopNotes summary{cursor:pointer;font-size:13px;color:var(--silt);letter-spacing:.06em;padding:4px 0}
    #coopNotes summary:hover{color:var(--beam)}
    #coopNotes p{margin:6px 0}
    @media(max-width:700px){#coopDialog .lobbyCols,#coopDialog .roomCols{grid-template-columns:1fr}#coopChatSlot{min-height:220px}}
    /* 双栏时座位栏自己滚动，不把聊天输入框挤出面板 */
    @media(min-width:701px){#coopDialog .roomSide{contain:size}}
    @media(max-height:520px){#coopDialog .lobbyCard p{display:none}#coopLobby{min-height:230px}#coopChatSlot{min-height:150px}
      #coopSeats>div{padding:3px 0;font-size:13px}#coopDialog #coopInfo{font-size:12px;margin:4px 0}
      #coopDialog .roomBar input{padding:6px 10px}#coopDialog .roomBar button,#coopDialog .roomSide button{min-height:34px;padding-block:5px}
      #coopDialog .roomSide>.deck{order:-1;margin:0 0 6px}}
    #coopDialog .bookHead small{color:var(--beam);letter-spacing:.15em}
    #coopDialog h2{font:600 25px/1.3 var(--f-serif);letter-spacing:.08em;margin:0}
    #coopDialog p{font-size:13px;color:var(--silt);line-height:1.75;margin:12px 0}
    #coopDialog small{color:var(--silt);font:15px var(--f-num);letter-spacing:.04em}
    #coopDialog .deck{display:flex;align-items:stretch;gap:8px;margin:12px 0;flex-wrap:wrap}
    #coopDialog button{margin:0;min-height:40px;padding:8px 12px;flex:1 1 auto;font-size:14px;border-radius:4px}
    #coopDialog button:active{filter:brightness(.86)}
    #coopDialog button:disabled{opacity:.48;cursor:default}
    #coopDialog input{min-width:0;flex:1 1 140px;user-select:text;color:var(--line);background:#07161a;border:1px solid var(--edge);border-radius:4px;padding:10px;font:15px var(--f-num)}
    #coopSeats>div{padding:8px 0;border-top:1px solid var(--rule);display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:14px}
    #coopSeats b{white-space:nowrap;font-weight:400;color:#a3cec5} #coopSeats span{min-width:0;overflow-wrap:anywhere}
    #coopDialog #coopError{color:#ffbb90;overflow-wrap:anywhere}
    #coopHud{position:fixed;left:50%;transform:translateX(-50%);top:6vh;z-index:38;pointer-events:none;font-size:14px;letter-spacing:.04em;color:#aff2ce;background:#041b23de;border:1px solid #659d93;border-radius:5px;padding:7px 15px}
    #coopDialog #coopBack{flex:none;align-self:center;background:none;border:0;padding:6px 0;color:var(--line)}
    #coopDialog #coopBack::before{content:'←';margin-right:6px}
    #coopDialog #coopBack:hover{color:var(--beam)}
    #coopDialog #coopError:empty{display:none}
    #coopWait{margin:auto;width:min(780px,90vw);padding:24px 0;display:grid;grid-template-columns:1fr 1fr;gap:5%;align-items:center}
    #coopWait>div{min-width:0}
    #coopWait h2{font:600 clamp(24px,3vw,34px)/1.4 var(--f-serif);letter-spacing:.1em;margin:8px 0}
    #waitHint{margin:0;color:#c5d7d1}
    #waitCount{display:flex;gap:12px;align-items:center;color:var(--beam);font-size:13px;letter-spacing:.13em}
    #waitCount::before{content:'';width:14px;height:14px;border:2px solid #f4cf7a45;border-top-color:var(--beam);border-radius:50%;animation:waitTurn 1.1s linear infinite}
    @keyframes waitTurn{to{transform:rotate(360deg)}}
    @media(prefers-reduced-motion:reduce){#waitCount::before{animation:none}}
    #waitList{margin:22px 0 14px}
    #waitList div{display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--hair);padding:9px 0}
    #waitList div::before,#coopSeats .occupied::before{content:'';display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;background:var(--seat)}
    #coopSeats .occupied::before{margin-right:8px}
    #waitList span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    #waitList b{flex:none;margin-left:auto;font-weight:400;color:var(--beam)}
    #waitList .done b{color:#86e3c4}
    #waitError{color:#ffbb90}
    #waitExit{font-size:13px;padding:6px 12px}
    #coopWait #coopChatSlot{height:clamp(235px,38dvh,310px)}
    body.touch #coopWait,body.touch #coopWait *{touch-action:pan-y}
    @media(max-height:520px){
      #coopWait{padding:12px 0}#coopWait h2{margin:3px 0;font-size:24px}
      #waitList{margin:8px 0 10px}#waitList div{padding:5px 0}
    }
    @media(max-width:680px){#coopWait{grid-template-columns:1fr;gap:18px;width:min(430px,90vw)}}
    #coopLeave{margin:auto;width:min(410px,92vw);color:var(--line);padding:24px}
    #coopLeave::backdrop{background:#000b}
    #coopLeave h2{margin:0 0 12px}
    #coopLeave p{margin:0}

    #teamRoster{border-top:1px solid var(--hair);margin-top:12px;padding-top:8px;color:var(--silt);font-size:13px}
    #teamRoster div{display:flex;justify-content:space-between;gap:12px;line-height:1.8}
    #teamRoster span{flex:1 1 auto;min-width:4em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #teamRoster b{flex:0 1 auto;min-width:0;text-align:right;color:#aff2ce;font-weight:400}
    #teamRoster [data-tone=shore] b{color:#e9dcb4}
    #teamRoster [data-tone=dead] b{color:#ff7a62}
    #teamRoster [data-tone=off] b{color:var(--silt)}
    @media(min-width:640px) and (max-height:540px), (min-width:681px) and (max-width:1000px){
      #surface #surfaceCard.teamReport{width:min(930px,94vw);width:min(930px,calc(96vw - env(safe-area-inset-left) - env(safe-area-inset-right)))}
      #surface .teamReport .surfLeft{grid-template-columns:minmax(0,1fr) clamp(222px,32vw,300px)}
      .teamReport .surfActions .btnRow button{min-height:44px;font-size:14px;padding-inline:3px;letter-spacing:0}
      .teamReport #teamRoster{font-size:12px;margin-top:6px;padding-top:5px}
      .teamReport #teamRoster div{gap:5px;line-height:1.55}
      .teamReport #teamRoster b{flex:none;white-space:nowrap}
    }
    @media(max-width:639px) and (max-height:540px){
      #surface .teamReport .surfLeft{grid-template-columns:1fr}
      .teamReport .surfActions{grid-row:1}
    }

    @media(max-height:720px){
      #coopHome,#coopRoom{margin-top:8px}
      #coopDialog .deck{margin:8px 0}
      #coopDialog p{margin:6px 0;line-height:1.5}
      #coopSeats>div{padding:6px 0}
    }
    /* 宽屏把建房和加入码放到列表右边，进房后仍用原来的组队面板。 */
    @media(min-width:1000px) and (min-height:620px){
      #coopDialog:has(#coopHome:not([hidden])){width:min(1460px,98vw);height:min(980px,96dvh)}
      #coopFace:has(#coopHome:not([hidden])){padding:clamp(12px,2vh,24px) 2.5%}
      #coopHome,body.touch #coopHome{display:grid;flex:1 0 auto;grid-template-columns:minmax(0,1fr) clamp(322px,25vw,360px);
        grid-template-rows:auto 1fr;gap:12px 18px}
      #coopLobby,body.touch #coopLobby{grid-area:1/1/3/2;min-width:0;min-height:360px}
      body.touch #lobbyList{contain:size;max-height:none}
      #coopDialog .lobbyMe input{flex:1}
      #coopDialog #lobbyFilter{flex:1 1 132px;max-width:210px}
      #coopDialog .lobbyCols{grid-template-columns:1fr;align-content:start}
      #coopDialog .lobbyCard .deck{flex-wrap:nowrap}
      #coopDialog .lobbyCard .deck input{flex:1 1 0}
      #coopDialog .lobbyCard .deck button{flex:0 0 auto}
      #coopDialog #coopLan,#coopDialog #coopCreateInvite{flex:1 1 auto;padding-inline:8px}
      #lobbyList{grid-template-columns:repeat(auto-fill,minmax(min(255px,100%),1fr))}
      #lobbyList .rMeta{color:#a5bdb5}
      #coopDialog #lobbyList button:disabled{opacity:.76}
    }
    /* 横屏手机让昵称与标题共用一行，保留列表自身的滑动区域。 */
    @media(min-width:780px) and (max-height:520px){
      #coopFace:has(#coopHome:not([hidden])){padding:8px 3%}
      #coopFace:has(#coopHome:not([hidden])) .bookHead{padding-bottom:6px;min-height:34px}
      #coopDialog .lobbyMe{position:absolute;right:calc(3% + 68px);top:8px;width:min(28vw,250px)}
      #coopDialog .lobbyMe input{flex:1}
      #coopDialog .lobbyHead{padding-block:5px}
      #coopDialog #lobbyList button{padding-block:5px}
    }
    #teamTrade{box-sizing:border-box;margin:auto;width:min(780px,96vw);max-width:none;max-height:93dvh;padding:clamp(12px,2.5vw,26px);background:linear-gradient(135deg,#123537f7,#05181cf7);color:#ecf5ee;border:1px solid #83b4aa92;border-radius:9px;box-shadow:0 22px 80px #0009;overflow:hidden;font:15px/1.45 var(--f-sans)}
    #teamTrade[open]{display:flex;flex-direction:column;gap:12px}
    #teamTrade::backdrop{background:#010a1044}
    #teamTrade header,#teamTrade .tradeCols button{display:flex;justify-content:space-between;align-items:center;gap:10px}
    #teamTrade h2,#teamTrade p{margin:0}#teamTrade h2{font:600 21px/1.5 var(--f-serif);overflow-wrap:anywhere}
    #teamTrade small,#teamTrade p{letter-spacing:.05em;color:#b1cfc9;font-size:13px}
    #teamTrade .tradeCols{display:grid;grid-template-columns:1fr 1fr;gap:16px;min-height:0;overflow:auto;overscroll-behavior:contain}
    #teamTrade h3{margin:0 0 6px;font-size:15px;color:#8ee5cd;border-bottom:1px solid #b0d3ce50;padding-bottom:7px}
    #teamTrade .tradeCols section+section :is(h3,b){color:#ffae87}
    #teamTrade .tradeCols button{font-size:14px;width:100%;min-height:50px;margin:4px 0;padding:4px 10px;text-align:left}
    #teamTrade .tradeCols svg{flex:none;width:39px;height:40px}#teamTrade .tradeCols span{flex:1}
    #teamTrade .tradeCols b{white-space:nowrap;color:#8ee5cd}#tradeClose{padding:8px 12px;white-space:nowrap}
    #teamTrade p{margin-top:12px}#tradeNotice{color:#ffcf80;font-size:14px;min-height:1.5em}
    @media(max-width:580px){#teamTrade .tradeCols{display:block}#teamTrade .tradeCols section+section{margin-top:16px}#teamTrade .tradeCols>section>div{max-height:30dvh;overflow:auto}}
    @media(max-height:500px){#teamTrade[open]{gap:5px;padding:10px 14px}#teamTrade small{display:none}}
    #coopDialog [hidden],#coopHud:empty{display:none!important}`;
    document.head.append(style);
    $('btnContinue').insertAdjacentHTML('afterend',`<button id="btnCoop" type="button" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8m2 2a5 5 0 0 1 4 5v2"/></svg>
      联机模式<small>2–4 人</small></button>`);
    document.body.insertAdjacentHTML('beforeend',`<div id="coopHud"></div><dialog id="coopDialog" aria-labelledby="coopTitle"><div id="coopFace">
      <header class="bookHead"><div><h2 id="coopTitle" tabindex="-1" autofocus>联机模式</h2><span id="coopSub"></span></div><small id="coopCount">2–4 人</small></header>
      <div id="coopHome">
        <label class="lobbyMe">我的名字<input id="coopNick" maxlength="12" autocomplete="off" spellcheck="false" placeholder="潜水员"></label>
        <section id="coopLobby" aria-labelledby="lobbyTitle"><div class="lobbyHead"><h3 id="lobbyTitle">公开房间</h3>
          <span id="lobbyScan" role="status"><i></i><span id="lobbyStatus">正在搜索…</span></span>
          <input id="lobbyFilter" type="search" aria-label="搜索房间" autocomplete="off" placeholder="搜索房间名或房主"></div>
          <ol id="lobbyList"></ol></section>
        <div class="lobbyCols">
          <form id="coopCreateForm" class="lobbyCard">
            <div class="createHead"><h3>自建房间</h3><label>人数上限<select id="coopCapacity">
              <option value="2">2 人</option><option value="3">3 人</option><option value="4" selected>4 人</option>
            </select></label></div>
            <div class="deck"><input id="coopRoomName" maxlength="16" autocomplete="off" aria-label="房间名" placeholder="房间名（选填）">
              <div class="seg" role="group" aria-label="房间可见性"><button type="button" id="coopPublic">公开</button><button type="button" id="coopPrivate">私密</button></div></div>
            <div id="coopSource"><span id="coopSourceLabel"></span><button id="coopChoose" type="button">选择存档</button></div>
            <label id="coopMarkerLabel"><input type="checkbox" id="coopMarkers">在地图上标记队友位置</label>
            <div class="deck"><button id="coopLan" class="primary">创建房间</button><button id="coopCreateInvite" type="button" hidden>建房并邀请在线玩家</button></div>
            <p id="coopHint"></p></form>
          <form id="coopJoinForm" class="lobbyCard"><h3>凭加入码加入</h3>
            <div class="deck"><input id="coopCode" aria-label="局域网加入码" autocomplete="off" maxlength="128" required placeholder="粘贴完整加入码"><button id="coopJoin">加入</button></div>
            <p id="coopJoinHint">私密房间不在大厅里显示，向房主要加入码。</p></form>
        </div></div>
      <div id="coopRoom"><div class="roomBar"><div class="deck"><input id="coopId" aria-label="我的加入码" readonly><button id="coopCopy">复制加入码</button><button id="coopInvite" type="button" hidden>邀请在线玩家</button></div></div>
        <div id="coopMapBar"><span id="coopMapLabel"></span></div>
        <div class="roomCols"><div id="coopChatSlot"></div><div class="roomSide">
          <div id="coopSeats"></div><p id="coopInfo"></p><div class="deck"><button id="coopReady">准备</button><button id="coopGo" class="primary">出发</button></div>
          <details id="coopNotes"><summary>远征须知</summary><p>建房时锁定地图，换房主也不换图。完全拟真需安全出水或抵达另一座天坑才同步测绘，其他难度自动同步。进度只写回建房人选定的存档。本次难度可以和存档不同，比存档低时不写回。</p><p>窄洞请排队。水下面对面靠近，按交互键赠送装备或抢取队友的侧挂瓶。</p><p>休闲无需减压。其他难度到自己的停留层后，轻按${IS_TOUCH ? '减压卡' : ' ' + K('deco') + ' '}快进本站，再按取消。只影响自己。</p><p>${IS_TOUCH ? '远征中点左侧「聊天」打字。' : '远征中按回车打字，Esc 收起。'}</p></details>
        </div></div></div>
      <p id="coopError" role="alert"></p><button id="coopBack">返回主菜单</button></div></dialog>`);
    modal=$('coopDialog');
    CoopPlan.mount(api);
    $('coopLan').textContent='创建局域网房';
    $('lobbyTitle').textContent='局域网公开房间';
    $('coopJoinHint').textContent='私密房间不在大厅显示，粘贴房主复制的完整加入码。';
    if (info.web) {
      $('btnCoop').querySelector('small').textContent='全服共探';
      $('coopLan').textContent='创建房间';
      $('lobbyTitle').textContent='公开房间';
      $('coopJoinHint').textContent='私密房间不在大厅里显示，向房主要 8 位加入码。';
      $('coopCode').placeholder='输入 8 位加入码';
      $('coopCode').setAttribute('aria-label','网页房间加入码');
      $('coopCode').autocapitalize='characters';
      $('coopCode').spellcheck=false;
    }
    modal.addEventListener('keydown', e => e.stopPropagation());
    $('btnCoop').onclick=open;
    $('coopNick').value=store.get(NICK_KEY)||'';
    $('coopNick').onchange=()=>{ $('coopNick').value=CoopChat.clean($('coopNick').value,12); store.set(NICK_KEY,$('coopNick').value); };
    isPublic=store.get(PUBLIC_KEY)!=='0';
    const visibility=on=>{
      isPublic=on; store.set(PUBLIC_KEY,on?'1':'0');
      $('coopPublic').setAttribute('aria-pressed',on); $('coopPrivate').setAttribute('aria-pressed',!on);
      $('coopHint').textContent=(on?(info.web?'任何人都能从大厅加入。':'同一局域网的玩家可从大厅加入。'):'私密房间只能凭加入码进入。')+'两人即可出发，到达岸站后有空位可加入。';
      $('coopCreateInvite').hidden=!(info.web && on);
    };
    visibility(isPublic);
    $('coopPublic').onclick=()=>visibility(true); $('coopPrivate').onclick=()=>visibility(false);
    $('coopCreateForm').onsubmit=e=>{ e.preventDefault(); run(()=>api.connect()); };
    if (SEA) {
      $('coopCreateForm').hidden=true;
      $('coopCreateForm').insertAdjacentHTML('afterend',`<div class="lobbyCard" id="coopToCave"><h3>${bi('好友远征','Friends expedition')}</h3><p>${bi('好友房在「无光之域」里进行，用那边的存档建房。','Friend rooms take place in the Lightless Realm and use a save from that map.')}</p><div class="deck"><button type="button">${bi('去那边建房','Create one there')}</button></div></div>`);
      $('coopToCave').querySelector('button').onclick=api.toCave;
    }
    $('coopJoinForm').onsubmit=e=>{ e.preventDefault(); run(()=>api.connect($('coopCode').value)); };
    $('coopCreateInvite').onclick=()=>run(async()=>{ await api.connect(); if (api.room) sendInvite(); });
    $('coopInvite').onclick=sendInvite;
    $('lobbyFilter').oninput=()=>{ $('lobbyList').scrollTop=0; renderLobby(); };
    $('lobbyList').onclick=e=>{
      const b=e.target.closest('button[data-code]');
      if (b && !b.disabled) run(()=>api.connect(b.dataset.code));
    };
    $('coopCopy').onclick=async()=>{
      $('coopId').focus(); $('coopId').select();
      try {
        if (navigator.clipboard) await navigator.clipboard.writeText($('coopId').value);
        else if (!document.execCommand('copy')) throw Error();
        $('coopCopy').textContent='已复制';
      } catch { $('coopError').textContent='加入码已选中，请手动复制。'; }
    };
    $('coopReady').onclick=api.toggleReady; $('coopGo').onclick=api.launch;
    $('coopBack').onclick=()=>api.room?api.leave():close();
    modal.addEventListener('close',()=>{ api.browse(false); CoopChat.sync(); });
    modal.oncancel=e=>{ if (api.room || busy) e.preventDefault(); };
    if (api.trip) {
      $('loading').insertAdjacentHTML('afterbegin',`<section id="coopWait" aria-labelledby="waitTitle">
        <div>
          <div role="status"><div id="waitCount"></div><h2 id="waitTitle"></h2><p id="waitHint"></p></div>
          <div id="waitList"></div>
          <div id="waitError" role="alert"></div>
          <button id="waitExit">离开队伍</button>
        </div>
      </section>`);
      $('loading').classList.add('assembling');
      $('coopWait').append($('coopChatSlot'));
      $('coopWait').onkeydown=e=>e.stopPropagation();
      $('waitExit').onclick=confirmLeave;
      $('dockExit').setAttribute('aria-label','个人菜单');
      $('surfaceCard').classList.add('teamReport');
      $('pause').querySelector('.pauseCard').classList.add('teamMenu');
      $('pause').querySelector('h2').textContent='个人菜单';
      document.body.insertAdjacentHTML('beforeend',`<dialog id="coopLeave" class="card" aria-labelledby="leaveTitle">
        <h2 id="leaveTitle">离开本次远征？</h2><p id="leaveNote"></p>
        <div class="btnRow"><button id="leaveCancel" class="primary" autofocus>继续远征</button>
        <button id="leaveConfirm" class="danger">确认离开</button></div></dialog>`);
      $('leaveCancel').onclick=()=>$('coopLeave').close();
      $('leaveConfirm').onclick=()=>api.leave();
      $('coopLeave').onkeydown=e=>e.stopPropagation();
    }
  }
  function refreshWait() {
    const r=api.room, refill=api.trip.refill;
    const members=r.members.filter(m=>api.trip.ids.includes(m.id));
    const count=members.filter(m=>api.loaded.has(m.id)).length;
    $('waitCount').textContent=refill?'好友远征 · 补位':`全队已载入 ${count} / ${members.length}`;
    $('waitTitle').textContent=api.reconnecting?'正在重新连接':refill?'正在加入远征':
      count===members.length?'正在进入岸站':'等待队友载入';
    $('waitHint').textContent=api.reconnecting?'网络暂时中断，正在自动归队。':refill?'队伍已出发，连接后将自动进入岸站。':
      '你已载入。全员到齐后自动进入岸站，无需再次准备。';
    if (r.shared) {
      $('waitCount').textContent=api.trip.region?bi('全服共探 · 帕劳','Shared dive · Palau'):'全服共探 · 正常';
      $('waitTitle').textContent=api.reconnecting?'正在重新连接':'正在读取常驻地图';
      if (!api.reconnecting) $('waitHint').textContent='从服务器同步探索进度、引导绳、荧光棒和存放的气瓶。';
    }
    if (!refill && !r.shared) $('waitList').replaceChildren(...members.map(m=>{
      const row=document.createElement('div'), name=document.createElement('span'), state=document.createElement('b');
      row.style.setProperty('--seat',colors[api.trip.ids.indexOf(m.id)]);
      name.textContent=m.name+api.honours(m.id)+(m.id===r.me?'（你）':'')+(m.id===r.host?' · 房主':'');
      const done=api.loaded.has(m.id);
      row.classList.toggle('done',done);
      state.textContent=done?'✓ 已载入':'载入中…';
      row.append(name,state); return row;
    }));
    CoopChat.sync();
  }
  function confirmLeave() {
    const dialog=$('coopLeave'), room=api.room;
    if (!room || dialog.open) return;
    const handoff=room.host===room.me && room.members.length>1;
    $('leaveCancel').textContent=api.waiting?'继续等待':'继续远征';
    let map=api.started?'离开前会把测绘交给队友。':'';
    if (api.owner) {
      map='已汇总的测绘会写回你的存档。';
      if (room.members.length>1) map+=api.web?'房间解散后，请在这台设备上打开游戏接收后续进度。':'局域网离队后无法补收队友的后续测绘。';
    } else if (room.plan?.creator===room.me) map+='本次难度比存档低，测绘不写回存档。';
    if (game.pendingSurvey) map+='本潜未确认的测绘会作废。';
    $('leaveNote').textContent='主动离开后无法恢复本次潜水。'+map+(handoff?'队友将接任房主，继续远征。':
      room.members.length>1?'队友可继续远征。':'本局合作进度将结束。');
    if (room.shared) $('leaveNote').textContent='离开会结束本次潜水。服务器保留已同步的探索和放置物，下次从岸站出发。';
    dialog.showModal();
  }
  // 个人菜单和出水报告共用一份名单，状态和队伍面板一致。只在显示内容变化时更新节点。
  let list, lastRoster='';
  function roster(parent) {
    if (!list) { list=document.createElement('section'); list.id='teamRoster'; }
    parent.append(list);
    parent.scrollTop=0;
    refreshRoster();
  }
  function refreshRoster() {
    if (!list || !api.room || (!game.paused && game.state!=='surface')) return;
    if (game.paused) $('pauseMode').textContent=api.detached?'已离线 · 独自返程':api.reconnecting?'正在自动归队':'队友仍在行动';
    const team=CoopTeam.list();
    const rows=team.map(o=>{
      const net=!o.me && o.present && !api.detached ? CoopTeam.netText(o) : '';
      return [o.name+api.honours(o.id)+(o.me?'（你）':'')+(o.host?' · 房主':''),o.label+(net?' · '+net:''),o.tone];
    });
    const present=team.filter(o=>o.present).length;
    const title=api.detached?'已离线 · 独自返程':api.room.shared?`全服共探 · ${present} 人`:`远征队伍 · ${present}/${api.room.capacity||4} 人`;
    const key=title+JSON.stringify(rows);
    if (lastRoster===key) return;
    lastRoster=key;
    list.replaceChildren(title,...rows.map(([name,status,tone])=>{
      const row=document.createElement('div'), who=document.createElement('span'), what=document.createElement('b');
      who.textContent=name; what.textContent=status; row.dataset.tone=tone; row.append(who,what); return row;
    }));
  }
  async function run(fn) {
    if (busy || !roomsReady()) return;
    busy=true; $('coopError').textContent=''; refresh();
    try { await fn(); } catch(e) { error(e?.message||'连接失败，请检查加入码'); }
    finally { busy=false; refresh(); }
  }
  function refresh() {
    if (api?.waiting && roomsReady()) {
      if (api.loaded.has(api.room.me)) refreshWait();
      return;
    }
    if (!modal || !modal.open) return;
    if (!roomsReady()) {
      $('coopHome').hidden=$('coopRoom').hidden=true;
      for (const id of ['coopLan','coopCode','coopJoin','coopReady','coopGo']) $(id).disabled=true;
      $('coopTitle').textContent='联机模式'; $('coopSub').textContent='';
      $('coopError').textContent=launchHint;
      $('coopBack').textContent='返回主菜单'; $('coopBack').disabled=false;
      return;
    }
    const r=api.room;
    if (!r && inviteState==='sent') {
      inviteState=''; $('coopError').textContent='';
    }
    if ($('coopHome').hidden!==!!r) $('coopFace').scrollTop=0;
    CoopPlan.refresh();
    $('coopHome').hidden=!!r; $('coopRoom').hidden=!r;
    $('coopBack').textContent=r?'离开房间':'返回主菜单';
    for (const id of ['coopLan','coopChoose','coopMarkers','coopCreateInvite','coopJoin','coopCode','coopBack','coopNick','coopRoomName','coopCapacity']) $(id).disabled=busy;
    // 网页版在房间里也继续收大厅消息，用来显示在线人数
    api.browse(!r || !!status.web);
    liveBits();
    CoopChat.sync();
    if (!r) {
      $('coopTitle').textContent='联机模式'; $('coopCount').textContent=status.web?'':'2–4 人';
      if (status.web && !palauTimer && !askingPalau) askPalau();
      renderLobby();
      return;
    }
    if (r.shared) {
      $('coopTitle').textContent='正在进入全服共探';
      $('coopCount').textContent=r.members.length+' 人';
      $('coopRoom').hidden=true;
      return;
    }
    const owner=r.me===r.host, members=r.members;
    if ($('coopId').value!==r.id) { $('coopId').value=r.id; $('coopCopy').textContent='复制加入码'; }
    $('coopTitle').textContent=r.name||'好友远征';
    $('coopCount').textContent=`${members.length}/${r.capacity||4} 人`;
    $('coopSeats').replaceChildren(...Array.from({length:r.capacity||4},(_,i)=>{
      const m=r.slots?members.find(m=>m.id===r.slots[i]):members[i], row=document.createElement('div'), name=document.createElement('span'), label=document.createElement('b');
      name.textContent=`0${i+1}　`+(m?m.name+api.honours(m.id)+(m.id===r.me?'（你）':'')+(m.id===r.host?' · 房主':''):'等待队友');
      // 座位色与潜水服色带一致
      if (m) { name.className='occupied'; name.style.setProperty('--seat',colors[i]); }
      label.textContent=!m?'—':api.ready.has(m.id)?'已准备':'未准备';
      row.append(name,label); return row;
    }));
    $('coopGo').hidden=!owner;
    $('coopReady').textContent=api.ready.has(r.me)?'取消准备':'准备';
    $('coopReady').disabled=api.reconnecting;
    $('coopGo').disabled=api.reconnecting || members.length<2 || !members.every(m=>api.ready.has(m.id));
    $('coopInfo').textContent=owner?'至少两人且全员准备后出发。':'准备完成后，等待房主出发。';
  }
  // 副标题和邀请按钮随在线人数、冷却变化，单独刷新，不重建座位和列表
  function liveBits() {
    if (!modal?.open || !roomsReady()) return;
    const r=api.room, count=status.web && online!==null ? ` · 在线 ${online} 人` : '';
    $('coopSub').textContent=api.reconnecting?'网络中断，正在自动归队…':!r?'联机大厅'+count:
      (r.public===false?'私密房间':r.public?'公开房间':'')+(r.diff&&DIFFICULTIES[r.diff]?' · '+DIFFICULTIES[r.diff].name:'')+count;
    const b=$('coopInvite');
    b.hidden=!status.web || !r || r.public!==true;
    if (b.hidden) return;
    const left=inviteRoom===r.id?Math.ceil((inviteUntil-Date.now())/1000):0, full=r.members.length>=(r.capacity||4);
    b.disabled=busy || api.reconnecting || full || left>0;
    b.textContent=full?'房间已满':left<=0?'邀请在线玩家':inviteState==='pending'?'正在邀请…':
      inviteState==='sent'?`已邀请 · ${left} 秒`:`稍候 · ${left} 秒`;
    b.title='向所有在线玩家发组队邀请，同一房间每分钟一次';
    if (left>0 && !inviteTimer) inviteTimer=setInterval(()=>{
      if (modal.open && api.room?.id===inviteRoom && inviteState==='pending' && Date.now()>=inviteUntil) {
        inviteState='';
        error('尚未收到邀请回执，请检查连接后重试，也可以复制加入码。');
      }
      if (!modal.open || Date.now()>=inviteUntil) { clearInterval(inviteTimer); inviteTimer=0; if (!modal.open) return; }
      liveBits();
    },1000);
  }
  function sendInvite() {
    const r=api.room;
    if (!r || !status.web) return;
    $('coopError').textContent='';
    // 等待服务器回执期间防止连点。
    inviteRoom=r.id; inviteUntil=Date.now()+6500; inviteState='pending';
    api.invite(); liveBits();
  }
  // 服务器回话：发出后全队共用冷却，并写进聊天；被拒时只告诉点按钮的人
  function invited(e) {
    const r=api.room;
    if (!r) return;
    inviteRoom=r.id;
    inviteUntil=Number.isFinite(e.wait)?Date.now()+clamp(e.wait,0,120000):0;
    inviteState=typeof e.error==='string'?'wait':'sent';
    if (typeof e.error==='string') { $('coopError').textContent=e.error; liveBits(); return; }
    const count=Number.isSafeInteger(e.count)?e.count:0, who=typeof e.name==='string'?CoopChat.clean(e.name,12):'队友';
    $('coopError').textContent=count?'邀请已发送 · 等待玩家加入':'当前没有其他在线玩家，可复制加入码发给好友';
    CoopChat.system(count?`${who} 向 ${count} 位在线玩家发出了组队邀请`:`${who} 发出了组队邀请，目前没有其他在线玩家`);
    liveBits();
  }
  function join(code) {
    open();
    run(()=>api.connect(code));
  }
  // 列表没变时不重建卡片，免得打断点击。
  function lobby(e) {
    lobbyRooms=Array.isArray(e.rooms)?e.rooms.filter(r=>r && typeof r.id==='string'):[];
    if (e.shared?.shared && status.web) lobbyRooms.unshift(e.shared);
    lobbyError=typeof e.error==='string'?e.error:'';
    online=Number.isSafeInteger(e.online)&&e.online>=0?e.online:lobbyError?null:online;
    liveBits();
    renderLobby();
  }
  // 帕劳的常驻房由单独的服务开着，大厅打开时每隔几秒问一次。没有这项服务就没有这张卡片。
  async function askPalau() {
    clearTimeout(palauTimer); palauTimer=0;
    if (askingPalau || !modal?.open || api.room || !roomsReady() || !status.web) return;
    askingPalau=true;
    try {
      const result=await api.palau();
      if (result) result.saved=await PalauPack.saved();
      palau=result;
      renderLobby();
    } finally {
      askingPalau=false;
      if (modal.open && !api.room) palauTimer=setTimeout(askPalau,8000);
    }
  }
  function palauCard() {
    const li=document.createElement('li'), b=document.createElement('button');
    b.type='button'; b.className='sharedWorld palauWorld'; b.dataset.code=palau.id; b.disabled=busy;
    b.innerHTML='<span class="rName"></span><span class="rMeta"></span><span class="rSeats"></span><b class="rAct"></b>';
    b.querySelector('.rName').textContent=bi('全服共探 · 帕劳','Shared dive · Palau');
    b.querySelector('.rMeta').textContent=bi('正常 · 服务器自动存档','Normal · saved on the server')+(palau.rescue>0?bi(` · ${palau.rescue} 人待搜寻`,` · ${palau.rescue} missing`):'');
    b.querySelector('.rSeats').textContent=bi(`${palau.count} 人在此 · `,`${palau.count} here · `)+(palau.saved?bi('随时加入','join anytime'):bi(`首次进入约下载 ${PALAU.size} MB`,`first visit downloads about ${PALAU.size} MB`));
    b.querySelector('.rAct').textContent=bi('进入','Enter');
    b.setAttribute('aria-label',bi(`全服共探，帕劳，常驻地图，正常难度，${palau.count} 人在此，进入`,`Shared dive, Palau, always open, normal difficulty, ${palau.count} here, enter`));
    li.append(b); return li;
  }
  function renderLobby() {
    if (!modal?.open || api.room || !roomsReady()) return;
    const norm=text=>text.normalize('NFKC').trim().toLowerCase();
    const q=norm($('lobbyFilter').value);
    const match=lobbyRooms.filter(r=>!q || norm([r.name,r.host,r.id,r.shared?'全服共探 常驻 无光之域 洞穴 shared dive cave lightless realm':''].filter(Boolean).join(' ')).includes(q));
    const showSea=palau && (!q || norm('全服共探 帕劳 shared dive Palau '+palau.id).includes(q));
    const canJoin=r=>r.state==='open' || r.state==='refill';
    const joinable=match.filter(canJoin).length+(showSea?1:0);
    $('lobbyScan').classList.toggle('off',!!lobbyError);
    $('lobbyStatus').textContent=lobbyError || (api.browsing?`持续搜索中 · ${joinable} 间可加入`:'正在搜索…');
    const sig=JSON.stringify([busy,q,lobbyError,match.map(r=>[r.id,r.name,r.host,r.title,r.witness,r.count,r.diff,r.state,r.capacity,r.rescue]),Census.shared,palau && [palau.count,palau.rescue,palau.saved]]);
    if (sig===lobbySig) return;
    lobbySig=sig;
    const rows=match.map(r=>{
      const li=document.createElement('li'), b=document.createElement('button');
      b.type='button'; b.dataset.code=r.id; b.disabled=busy || !canJoin(r);
      b.innerHTML='<span class="rName"></span><span class="rMeta"></span><span class="rSeats" aria-hidden="true"><i></i><i></i><i></i><i></i><span></span></span><b class="rAct"></b>';
      b.querySelector('.rName').textContent=r.name;
      b.querySelector('.rMeta').textContent=`房主 ${r.host}${r.title?' · '+SchoolRecord.name(r.title):''}${r.witness?' ✦ 无光带的见证者':''} · ${DIFFICULTIES[r.diff]?.name||'正常'}`;
      const capacity=r.capacity||4, action=({open:'加入',refill:'补位加入',full:'满员',run:'已出发'})[r.state];
      [...b.querySelectorAll('.rSeats i')].forEach((i,n)=>{ i.hidden=n>=capacity; i.classList.toggle('on',n<r.count); });
      b.querySelector('.rSeats span').textContent=`${r.count}/${capacity} 人`;
      b.querySelector('.rAct').textContent=action;
      b.setAttribute('aria-label',`${r.name}，房主 ${r.host}，${r.count}/${capacity} 人，${action}`);
      if (r.shared) {
        b.className='sharedWorld';
        b.querySelector('.rName').textContent='全服共探 · 常驻';
        const rescue=r.rescue>0 ? bi(r.rescue+' 人待搜寻 · ',r.rescue+' missing · ') : '';
        b.querySelector('.rMeta').textContent=bi('正常 · ','Normal · ')+rescue+bi('服务器自动存档','Auto-save');
        const counts=Census.shared;
        b.querySelector('.rSeats').textContent=bi(r.count+' 人在此 · ',r.count+' here · ')+
          (counts?.dives ? bi('累计 '+counts.dives+' 潜 · '+counts.deaths+' 人没回来',counts.dives+' dives · '+counts.deaths+' lost') : bi('随时加入','Join anytime'));
        if (counts?.dives) b.title=Census.text(counts);
        b.querySelector('.rAct').textContent='进入';
        b.setAttribute('aria-label',bi(`全服共探，常驻地图，正常难度，${rescue}${r.count} 人在此，进入`,`Shared dive, permanent map, normal, ${rescue}${r.count} here, enter`));
      }
      li.append(b); return li;
    });
    if (showSea) rows.splice(match[0]?.shared?1:0,0,palauCard());
    const note=text=>{ const li=document.createElement('li'); li.className='note'; li.textContent=text; return li; };
    if (!rows.length) rows.push(note(q?'没有匹配的房间。':lobbyError?'暂时无法获取房间列表。':'暂时没有公开房间。建一间，等队友来找你。'));
    const list=$('lobbyList'), focused=list.contains(document.activeElement) && document.activeElement.dataset.code;
    list.replaceChildren(...rows);
    if (focused) [...list.querySelectorAll('button')].find(b=>b.dataset.code===focused)?.focus({preventScroll:true});
  }
  function open() {
    if (api.waiting && roomsReady()) return refresh();
    if (!modal.open) { modal.showModal(); $('coopError').textContent=''; $('coopTitle').textContent='联机模式'; $('coopCopy').textContent='复制加入码'; lobbySig=''; Census.refresh(); askPalau(); }
    refresh();
  }
  function close() {
    modal.close();
    if (api.started) $('coopLeave').close();
  }
  const nick=()=>CoopChat.clean($('coopNick')?.value||'',12);
  const roomMeta=()=>({name:nick(),room:CoopChat.clean($('coopRoomName').value,16),public:isPublic,capacity:Number($('coopCapacity').value)});
  function error(text) {
    if (api.waiting && roomsReady()) {
      $('waitError').textContent=text;
      refresh();
      return;
    }
    open();
    if (status.web && /房间不存在|房间已关闭/.test(text)) text+='。请双方刷新到同一版本，再由房主重新建房并复制新码。';
    $('coopError').textContent=!roomsReady() || /no handler|EPIPE/i.test(text)?launchHint:text;
    $('coopError').scrollIntoView({block:'nearest'});
  }
  function hud(offline) {
    refreshRoster();
    const text=api.reconnecting?'网络中断 · 正在自动归队…':offline?(api.room.shared?'已离线 · 后续进度不保存':'已离线 · 独自返程'):'';
    if ($('coopHud').textContent!==text) $('coopHud').textContent=text;
  }
  return {mount,open,close,error,refresh,hud,confirmLeave,roster,lobby,lobbyChanged:renderLobby,invited,join,nick,roomMeta};
})();
