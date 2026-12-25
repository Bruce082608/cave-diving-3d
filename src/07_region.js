// =====================================================================
//  水域登记处。第一水域「无光之域」随所有版本发布。
//  第二水域「帕劳」尚未公开，代码只编进作者电脑上的本地版。网页版和公开下载版里
//  没有它，SEA 恒为 null，主菜单只显示预告。SEA_EDITION 由 build.js 写在本文件前面。
// =====================================================================
// 'event' 是限时共探用的网页：只能凭大厅发的归队票据进入，离开就回首页。
const REGION_KEY = 'wuguang_cave_region_v1';
const LIMITED_MAP = { key: 'palau', id: 'PALAUSEA', relay: 'palau', base: '/palau/', name: ['帕劳', 'Palau'], size: 70 };
let SEA = null;     // 本次进入的是第二水域时，指向它的全部接口
const regionGLSL = (part, glsl) => SEA ? SEA.glsl(part, glsl) : glsl;
