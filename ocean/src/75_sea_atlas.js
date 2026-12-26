// =====================================================================
//  帕劳 · 图鉴与成就
//  海里有天光，不必打灯：看着目标约半秒就算记录，暗处仍要用灯照亮。条目另存一章，不影响洞穴图鉴。
// =====================================================================
// [编号, 中文, 英文, 栖息地, 英, 说明, 英, 可辨认的距离, 组]
const SEA_ATLAS = [
  ['clown', '公子小丑鱼', 'Clown anemonefish', '海葵丛中', 'Among anemones', '身上有一层黏液，海葵的触手蜇不到它。靠近时它会先冲出来示威，再一头扎回触手里。', 'A coat of mucus protects it from the anemone. It charges at you first, then dives back between the tentacles.', 5],
  ['angel', '主刺盖鱼', 'Emperor angelfish', '珊瑚礁', 'Coral reef', '黄蓝相间的斜纹一直延伸到背鳍后缘，眼睛藏在一道深色面罩里。成对的个体往往守着同一片礁石。', 'Yellow and blue stripes sweep back to the dorsal fin, and a dark mask hides the eye. Pairs often guard one patch of reef.', 9],
  ['tang', '黄尾副刺尾鱼', 'Blue tang', '珊瑚礁', 'Coral reef', '宝蓝色的身体上有一笔黑色的调色板花纹。尾柄两侧各藏着一枚锋利的小刺。', 'A palette-shaped black mark runs over its royal blue body. A sharp spine lies folded on each side of the tail.', 8],
  ['butterfly', '蝴蝶鱼', 'Butterflyfish', '珊瑚礁', 'Coral reef', '细长的吻专门伸进石缝里啄食。眼睛上的黑带让天敌分不清哪一头是脑袋。', 'Its slim snout picks food out of crevices. The dark eye band confuses predators about which end is the head.', 7],
  ['idol', '镰鱼', 'Moorish idol', '珊瑚礁', 'Coral reef', '背鳍拖出一根长长的白丝，游动时像一面小旗。黑、白、黄三色宽带把身体分成几段。', 'A long white streamer trails from its dorsal fin. Bold black, white and yellow bands divide the body.', 8],
  ['parrot', '鹦嘴鱼', 'Parrotfish', '珊瑚礁', 'Coral reef', '牙齿长成了一副硬喙，啃食礁石表面的藻类。吞下的碎石磨细后排出，沙滩上不少白沙就是这样来的。', 'Its teeth have fused into a beak that scrapes algae off the reef. The rock it swallows comes out as fine white sand.', 9],
  ['anthias', '丝鳍拟花鮨', 'Sea goldie', '礁石边缘', 'Reef edge', '成片的橙色小鱼在珊瑚上方顶流觅食。危险靠近时，整群会一起缩回枝杈之间。', 'Clouds of orange fish feed in the current above the coral. At any threat they drop back between the branches together.', 8],
  ['fusilier', '黄蓝背梅鲷', 'Yellow-and-blueback fusilier', '外礁坡', 'Outer slope', '永远在赶路的鱼群。转弯时，蓝色的身体和黄色的背会同时闪一下。', 'Always on the move. When the school turns, blue flanks and yellow backs flash at the same instant.', 14],
  ['sweeper', '玻璃鱼', 'Glassfish', '洞口与洞厅', 'Cave mouths', '半透明的小鱼聚成一团铜色的云，挡住整个洞口。人穿过时，它们会自己让出一条路。', 'Half-transparent fish gather into a copper cloud that fills the cave mouth. They part to let you through.', 8],
  ['snapper', '四带笛鲷', 'Bluestripe snapper', '水道与沉礁', 'Channels', '四道蓝线画在明黄的身体上。白天成群悬停在背流处，几乎不动，夜里才散开觅食。', 'Four blue lines on bright yellow. By day the school hangs motionless out of the current, scattering at night to feed.', 12],
  ['batfish', '圆燕鱼', 'Orbicular batfish', '环礁水面附近', 'Atoll shallows', '像一只只银灰色的圆盘，好奇心很重。常会一声不响地跟在潜水员身后。', 'Silver discs with a great deal of curiosity. They often follow divers without a sound.', 12],
  ['jack', '六带鲹', 'Bigeye trevally', '大断层与蓝角', 'Big Drop-off and Blue Corner', '上百条鱼首尾相接，围成一根缓缓旋转的银色圆柱。站在中间往上看，天光会被它们切碎。', 'Hundreds swim nose to tail in a slowly turning silver column. From inside, they break the daylight into pieces.', 18],
  ['barracuda', '金梭鱼', 'Barracuda', '佩莱利乌角', 'Peleliu Corner', '细长的身体排成一道盘旋而上的风暴。洋流越急，队形越紧。', 'Slim bodies stacked into a spiral storm. The stronger the current, the tighter they pack.', 18],
  ['sardine', '沙丁鱼', 'Sardine', '鲤鱼岛', 'Carp Island', '鱼群没有领头的，每一条只跟着身边几条转向，整团却像一个活物。', 'No fish leads. Each only follows its nearest neighbours, yet the whole school moves like one creature.', 12],
  ['grouper', '豹纹鳃棘鲈', 'Coral grouper', '珊瑚礁', 'Coral reef', '通体朱红，密布蓝色小点。喜欢停在桌面珊瑚底下，等小鱼自己游过来。', 'Vermilion, peppered with blue spots. It waits beneath table corals for small fish to come to it.', 9],
  ['napoleon', '波纹唇鱼', 'Humphead wrasse', '外礁坡', 'Outer slope', '额头隆起，嘴唇厚实，成年个体可以超过一米五。眼睛会各自转动，慢慢打量你。', 'A humped forehead and thick lips, often over a metre and a half long. Its eyes turn independently to look you over.', 13],
  ['soldier', '锯鳞鱼', 'Soldierfish', '洞穴与悬挑', 'Caves and overhangs', '大眼睛，一身红。红光到不了深处，所以它在暗处几乎是隐形的。', 'Big eyes and a red coat. Red light never reaches the depths, so in the dark it is nearly invisible.', 8],
  ['lionfish', '蓑鲉', 'Lionfish', '礁石缝隙', 'Reef crevices', '张开的胸鳍像一圈扇子。背上的每根鳍棘都带毒，它因此从来不急着躲开。', 'Pectoral fins open like fans. Every dorsal spine is venomous, so it never hurries out of the way.', 6],
  ['moray', '爪哇裸胸鳝', 'Giant moray', '石缝', 'Crevices', '嘴一张一合只是在呼吸，不是要咬人。白天多半只露出脑袋。', 'The gaping mouth is only breathing, not a threat. By day it usually shows just its head.', 6],
  ['gardeneel', '花园鳗', 'Garden eel', '德国水道口的沙台', 'Sand flat off German Channel', '成百上千条从沙里探出半截身子，迎着水流摇摆。人还没靠近，就一片接一片缩了回去。', 'Hundreds sway from the sand, facing the current. Long before you arrive they sink out of sight, row after row.', 13],
  ['turtle', '玳瑁', 'Hawksbill turtle', '礁湖与珊瑚礁', 'Lagoon and reef', '背甲像叠放的瓦片，尖嘴专吃海绵。每隔一阵要回水面换一口气。', 'Shell plates overlap like roof tiles, and the pointed beak is made for eating sponge. It surfaces now and then to breathe.', 16],
  ['manta', '阿氏前口蝠鲼', 'Reef manta', '德国水道', 'German Channel', '翼展超过三米。它会在水道里来回盘旋，让小鱼清理身体。腹部的斑点每条都不一样。', 'More than three metres across. It circles in the channel while small fish clean it. No two bellies have the same spots.', 24],
  ['eagleray', '眼斑鹞鲼', 'Spotted eagle ray', '礁湖', 'Lagoon', '深色的背上撒满白点，拖着一条比身体还长的尾巴。常几只一起低低掠过沙地。', 'White spots on a dark back and a tail longer than its body. Small groups glide low over the sand.', 18],
  ['whaleshark', '鲸鲨', 'Whale shark', '菲律宾海', 'Philippine Sea', '海里最大的鱼，只吃浮游生物和小鱼。背上的斑点和条纹排成一张网，像身份证一样独一无二。', 'The largest fish in the sea, feeding on plankton and tiny fish. The grid of spots on its back is as unique as a fingerprint.', 34],
  ['reefshark', '乌翅真鲨', 'Blacktip reef shark', '礁湖与礁盘', 'Lagoon and reef flats', '背鳍顶端一抹黑，下面衬着白边。它巡视自己的领地，对潜水员保持距离。', 'A black tip on the dorsal fin, edged in white. It patrols its territory and keeps its distance from divers.', 18],
  ['hammerhead', '路氏双髻鲨', 'Scalloped hammerhead', '佩莱利乌角深处', 'Deep off Peleliu Corner', '宽阔的头里布满感应电场的小孔。白天成群绕着海山游动，夜里才各自捕食。', 'The wide head is packed with pores that sense electric fields. By day they circle the seamount in schools and hunt alone at night.', 24],
  ['whale', '座头鲸', 'Humpback whale', '菲律宾海', 'Philippine Sea', '胸鳍有身长的三分之一。隔着整片海就能听见它的歌，走近了才明白那声音有多大。', 'Its flippers are a third of its length. The song carries across the whole sea, and only up close do you grasp how loud it is.', 46],
  ['dolphin', '瓶鼻海豚', 'Bottlenose dolphin', '堡礁外侧', 'Outside the barrier reef', '听到咔嗒声时，它已经用声音把你看过一遍了。', 'By the time you hear the clicks, it has already seen you with sound.', 26],
  ['greyreef', '灰礁鲨', 'Grey reef shark', '蓝角与大断层', 'Blue Corner and Big Drop-off', '尾鳍后缘有一道宽黑边。它弓起背、压低胸鳍时，是在请你离开。面向它慢慢后退，别转身就逃。', 'A broad black band edges its tail. An arched back and lowered fins mean you are too close. Face it and back away slowly. Do not turn and flee.', 16],
  ['silvertip', '白边鳍真鲨', 'Silvertip shark', '外礁深处', 'Deep outer reef', '每片鳍都镶着白边。它胆子大，常从深处上来绕你看一圈，看够了才走。', 'Every fin is edged in white. A bold shark that rises from the deep to circle you, leaving once it has seen enough.', 18],
  ['longfin', '长鳍真鲨', 'Oceanic whitetip shark', '外海上层', 'Open ocean', '胸鳍长得像船桨，梢头一片斑驳的白。它在外海难得遇见食物，因此格外执着。始终盯着它，它才会犹豫。', 'Paddle-like fins with mottled white tips. Meals are rare in the open ocean, so it is persistent. Keep your eyes on it and it hesitates.', 20],
  ['tiger', '鼬鲨', 'Tiger shark', '佩莱利乌角与海沟上缘', 'Peleliu Corner and the trench rim', '体侧有老虎一样的竖纹，年纪越大越淡。喜欢从背后靠近，发现你在看它，多半会转开。', 'Tiger stripes fade with age. It prefers to come from behind, and usually turns away once it knows you are watching.', 20],
  ['sperm', '抹香鲸', 'Sperm whale', '帕劳海沟', 'Palau Trench', '公鲸长到十六米，方方的头占了身体的三分之一；母鲸小得多，十一米上下。歇息时会竖着悬在水里睡觉。那一下一下的嗒声，是它在用声音看路。', 'Bulls reach 16 m, a third of it square head, while females are about 11 m. They sleep hanging upright in the water. The steady clicking is the whale seeing with sound.', 34],
  ['bumphead', '隆头鹦嘴鱼', 'Bumphead parrotfish', '佩莱利乌角与外礁', 'Peleliu Corner and outer reefs', '额头顶着一个大包，成群啃食珊瑚，隔着老远就听得到咔嚓声。一条一年能啃下好几吨。', 'A great bump on the forehead. Herds crunch through coral loudly enough to hear from afar, several tonnes a year for each fish.', 14],
  ['nautilus', '帕劳鹦鹉螺', 'Palau nautilus', '一百米以下的陡坡', 'Steep slopes below 100 m', '只住在帕劳。壳里一格格的气室让它悬在水中，倒着喷水前进。这副模样几亿年来没怎么变过。', 'Found only in Palau. Gas-filled chambers keep it afloat as it jets along backwards. Its kind has hardly changed in hundreds of millions of years.', 7],
  ['jellymoon', '海月水母', 'Moon jelly', '开阔水域', 'Open water', '透明的伞里有四个马蹄形的环。它没有脑，也没有心脏，靠伞的收缩一下一下往前漂。', 'Four horseshoe rings show through the clear bell. It has no brain and no heart, only the slow pulse that carries it along.', 8],
  ['jellycrown', '冠水母', 'Crown jelly', '开阔水域', 'Open water', '伞顶隆起一圈紫色的疣突，像戴着王冠。小鱼常躲在它的口腕之间。', 'A ring of purple knobs rises from the bell like a crown. Small fish shelter among its arms.', 9],
  ['octopus', '蓝蛸', 'Day octopus', '礁石表面', 'On the reef', '皮肤能在一秒内换掉颜色和纹理。等你认出它时，它多半已经看了你很久。', 'Its skin changes colour and texture in under a second. By the time you spot it, it has been watching you for a while.', 5],
  ['lobster', '锦绣龙虾', 'Ornate spiny lobster', '洞厅石壁', 'Cave walls', '两根长触角在黑暗里不停探路。它没有大螯，遇险时靠猛甩尾巴倒着逃走。', 'Two long antennae feel through the dark. It has no big claws and escapes backwards with a flick of the tail.', 5],
  ['staghorn', '鹿角珊瑚', 'Staghorn coral', '浅礁', 'Shallow reef', '长得最快的造礁珊瑚之一，枝梢发白的部分是今年刚长出来的。', 'One of the fastest reef builders. The pale tips are this year’s growth.', 6, 1],
  ['table', '桌形轴孔珊瑚', 'Table coral', '外礁坡', 'Outer slope', '一层层平台都朝着阳光摊开。下面的阴影里总有鱼在歇脚。', 'Tier upon tier spreads out to catch the sun. There is always a fish resting in the shade below.', 9, 1],
  ['brain', '脑珊瑚', 'Brain coral', '珊瑚礁', 'Coral reef', '沟回里住着成千上万个水螅体。脸盆大的一团，往往已经长了上百年。', 'Thousands of polyps live in its folds. A dome the size of a basin may be over a hundred years old.', 5, 1],
  ['porites', '滨珊瑚', 'Boulder coral', '礁湖与外礁', 'Lagoon and slope', '一年只长一厘米。表面五颜六色的小“圣诞树”是管虫的鳃，影子一晃就会缩回去。', 'It grows about a centimetre a year. The coloured “Christmas trees” are the gills of tube worms and vanish at a passing shadow.', 7, 1],
  ['softcoral', '棘穗软珊瑚', 'Carnation coral', '断崖与悬挑', 'Walls and overhangs', '没有石质骨骼，靠充水把自己撑起来。水流越好，颜色越艳。', 'It has no stony skeleton and holds itself up with water. The better the current, the brighter it blooms.', 6, 1],
  ['seafan', '柳珊瑚', 'Sea fan', '断崖', 'Walls', '整张扇面总是横对着水流，好让每个水螅体都接到食物。', 'The fan always grows square to the current so that every polyp can feed.', 9, 1],
  ['anemone', '公主海葵', 'Magnificent anemone', '礁石高处', 'Reef tops', '几百根触手末端发亮，随涌浪一起起伏。小丑鱼把这里当作家。', 'Hundreds of pale-tipped tentacles sway with the swell. Clownfish call it home.', 6, 1],
  ['barrel', '桶状海绵', 'Barrel sponge', '外礁坡与断崖', 'Slopes and walls', '大得能装下一个人。它从外壁吸水，从桶口排出，一天要滤过成吨的海水。', 'Large enough to hold a person. It draws water through its walls and out of the top, filtering tonnes each day.', 9, 1],
  ['cupcoral', '筒星珊瑚', 'Sun coral', '洞顶与悬挑', 'Cave ceilings', '不需要阳光的珊瑚，倒挂在洞口的顶板上。触手张开时，像一片橙黄色的小花。', 'A coral that needs no sun, hanging from cave ceilings. With its tentacles out it looks like a field of orange flowers.', 5, 1],
  ['clam', '砗磲', 'Giant clam', '礁湖', 'Lagoon', '外套膜里养着藻类，蓝绿色的光泽来自细小的晶体。影子扫过时，两扇壳会慢慢合拢。', 'Algae live in its mantle, and tiny crystals give the blue-green shimmer. When a shadow passes, the shell slowly closes.', 5, 1],
  ['starfish', '蓝指海星', 'Blue sea star', '沙地与礁石', 'Sand and reef', '断掉的一条腕能重新长成完整的海星。', 'A single severed arm can grow into a whole new star.', 4, 1],
  ['crinoid', '海羊齿', 'Feather star', '礁石高处', 'Reef tops', '几十条羽毛状的腕张开来接住漂过的碎屑。它的家族比恐龙还古老。', 'Dozens of feathery arms catch drifting scraps. Its family is older than the dinosaurs.', 5, 1],
  ['window', '西亚斯隧道', 'Siaes Tunnel', '外礁崖壁 -28 m', 'Outer wall, 28 m', '崖壁里横着一条几十米长的大隧道，一头是大洞口，侧面开着窗。从洞里往外看，整片海都装在框里。', 'A great tunnel runs inside the reef wall, with a wide mouth and windows on the side. From inside, the whole sea fits in its frame.', 30, 2],
  ['tide', '吊灯洞', 'Chandelier Cave', '岩岛脚下', 'Under a rock island', '冰河时代海面低，这里是长满钟乳石的旱洞。海水涨上来以后，四个洞室的顶上都留着一汪空气，灯光一照，钟乳石像一盏盏吊灯。', 'In the ice ages the sea stood lower and this was a dry cave full of stalactites. Four flooded chambers still hold air at the top, and by torchlight the stalactites hang like chandeliers.', 24, 2],
  ['pot', '蓝洞', 'Blue Holes', '恩格梅利斯礁西缘', 'Western edge of Ngemelis Reef', '礁盘顶上四个洞口通进同一座大洞室，阳光从洞口一束束落下来。洞底约四十米，西面敞开的大门外就是深海。', 'Four holes in the reef top open into one great cavern, and shafts of sunlight fall through them. The floor lies at about forty metres, and the wide western door opens on the deep.', 40, 2],
  ['twin', '佩莱利乌角', 'Peleliu Corner', '群岛最南端', 'Southern tip of the islands', '菲律宾海和太平洋的海流在这里相撞。台地从十来米往外斜伸，边缘直落深海，流急的时候要抓牢礁石。', 'Currents from the Philippine Sea and the Pacific collide here. The plateau slopes away from ten metres to a sheer edge, and in a strong current you hold on tight.', 60, 2],
  ['stone', '七十群岛', 'Seventy Islands', '恩格梅利斯潟湖', 'Ngemelis Lagoon', '名叫七十群岛，其实只有三十多座。石灰岩小岛被海水啃细了腰，像一朵朵蘑菇。这里从一九五六年起就是保护区。', 'Named Seventy Islands, though there are fewer than forty. The sea has gnawed the limestone islets into mushrooms. It has been a preserve since 1956.', 60, 2],
  ['aoe', '巨龟遗骨', 'Bones of a Giant Turtle', '大断层崖脚', 'Foot of the Big Drop-off', '背甲比一间屋子还大，静静躺在崖脚的石台上。帕劳蓝洞的「末日神殿」里真有海龟迷路后留下的骨骸，可这么大的，没有任何图册记载过。', 'The shell is larger than a house, lying on a ledge at the foot of the wall. Lost turtles have left their bones in the Temple of Doom at Blue Holes, but no book records one this size.', 40, 2],
].map(([id, zh, en, hz, he, nz, ne, reach, group = 0], index) => ({ id, name: [zh, en], home: [hz, he], note: [nz, ne], reach, group, index }));
const SEA_ATLAS_BY = new Map(SEA_ATLAS.map(e => [e.id, e]));
const SEA_FLORA_ID = { coral_staghorn_a: 'staghorn', coral_staghorn_b: 'staghorn', coral_table_a: 'table', coral_table_b: 'table', coral_brain_a: 'brain', coral_brain_b: 'brain', coral_porites: 'porites', softcoral_a: 'softcoral', softcoral_b: 'softcoral', seafan_a: 'seafan', seafan_b: 'seafan', anemone: 'anemone', sponge_barrel: 'barrel', cupcoral: 'cupcoral', clam: 'clam', starfish: 'starfish', crinoid: 'crinoid' };
const SEA_VISTAS = [['window', -470, -34, -1094, 9], ['tide', 1060, -2, -1008, 8], ['pot', -640, -26, -799, 16], ['twin', 330, -18, 1085, 26], ['stone', 770, -3, -930, 90], ['aoe', 318, -256, 812, 9]];
// 八枚勋章：安全出水时结算
const SEA_MEDALS = [
  ['seaLeap', ['碧海初跃', 'First Leap'], ['从鲤鱼岛下水，潜到 8 米以下，安全出水。', 'Dive from Carp Island below 8 m and surface safely.']],
  ['seaSketch', ['千色图谱', 'A Thousand Colours'], ['在海洋图鉴里记录 15 种生物。', 'Record 15 living things in the sea atlas.']],
  ['seaTide', ['穿过鲤鱼岛', 'Through Carp Island'], ['从岸边的溶洞口进洞，穿过礁盘底下，从西面断崖的洞口游出，安全出水。', 'Enter the cave by the shore, pass beneath the reef, leave through an opening in the western wall and surface safely.']],
  ['seaPot', ['蓝洞之底', 'Bottom of the Blue'], ['从礁盘的洞口下到蓝洞四十米深的洞底，安全出水。', 'Reach the floor of the Blue Holes and surface safely.']],
  ['seaRide', ['与鲸同行', 'Beside the Giant'], ['在鲸鲨、座头鲸或抹香鲸身旁 10 米内同游 15 秒，安全出水。', 'Swim within 10 m of a whale shark, humpback or sperm whale for 15 seconds and surface safely.']],
  ['seaStorm', ['风暴之眼', 'Eye of the Storm'], ['在佩莱利乌角的梭鱼风暴中心停留 10 秒，安全出水。', 'Stay 10 seconds inside the barracuda storm at Peleliu Corner and surface safely.']],
  ['seaRiver', ['海底长河', 'The River Below'], ['从潟湖竖井的井底进入深处的水道，一直游到大断层的崖壁上。', 'Enter the deep passage at the foot of the lagoon shaft and follow it to the wall of the Big Drop-off.']],
  ['seaGuixu', ['大断层崖脚', 'Foot of the Drop-off'], ['下到大断层崖脚的石台，见到巨龟遗骨，再安全出水。', 'Reach the ledge at the foot of the Big Drop-off, find the giant turtle, and surface safely.']],
].map(([id, name, note], index) => ({ id, name, note, index }));

const SeaAtlas = (() => {
  const watch = new Map(), V = THREE.Vector3, p = new V(), d = new V(), q = new V();
  let timer = 0, tried = new Set();
  const seal = e => SeaSeals.art('bio', e.index);
  function notice(kind, html, text) {
    const now = performance.now();
    if (kind === 'atlas') audio.collection('fieldnote'); else if (now - (notice.last ?? -1e9) > 500) { notice.last = now; audio.collection('medal'); }
    const el = document.createElement('div'); el.className = 'achievementNotice struck ' + (kind === 'atlas' ? 'fieldFlash' : 'medalFlash');
    el.innerHTML = html + `<div class="struckText"><small>${kind === 'atlas' ? bi('图鉴点亮', 'Atlas entry') : bi('成就解锁', 'Medal earned')}</small><b></b></div>`;
    el.querySelector('b').textContent = text; $('achievementNotices').appendChild(el); setTimeout(() => el.remove(), 5200);
  }
  // 印章从一大张图里裁着画，裁到不同的格子时浏览器会换着法子采样，头一次各要两百多毫秒，所以每一枚都画到。加载时先解码，再近乎透明地画在最上层，等它真画出来
  async function warm() {
    const box = document.createElement('div'); box.inert = true; box.style.cssText = 'position:fixed;left:24px;top:72px;z-index:9999;opacity:.012;will-change:opacity;pointer-events:none';
    await Promise.all(Object.values(SeaSeals.ready).map(s => { const m = new Image(); m.src = s.url; return m.decode().catch(() => {}); }));
    box.innerHTML = [SEA_ATLAS.map(seal).join(''), SEA_MEDALS.map((m, i) => SeaSeals.art('medal', i, 'medal seal')).join('')].map(h => `<div class="achievementNotice struck fieldFlash" style="animation-delay:-2s;animation-iteration-count:infinite">${h}<div class="struckText"><small>图鉴点亮</small><b>帕劳</b></div></div>`).join('');
    document.body.append(box); for (let i = 0; i < 6; i++) await nextFrame(); setTimeout(() => box.remove(), 2500);
  }
  const clear = (a, b) => { const l = a.distanceTo(b); for (let t = .5; t < l - .5; t += Math.max(.3, WF.field(q.x, q.y, q.z) * .7)) { q.lerpVectors(a, b, t / l); if (WF.field(q.x, q.y, q.z) < .02) return false; } return true; };
  const lit = v => SeaLight.sample(v)[0] * Math.exp(.021 * Math.min(0, v.y)) > .07 || (U.uLCol.value.x > 0 && v.distanceTo(camera.position) < 15);
  function* candidates() {
    for (const t of SeaFauna.targets()) yield t;
    const hit = Math.min(7, traceField(camera.position, d, 7)); p.copy(camera.position).addScaledVector(d, hit);
    for (const { kind, data, o } of SeaFlora.around(p, 1.6)) { const id = SEA_FLORA_ID[kind.m]; if (id) yield [id, data, data[o], data[o + 1] + .15 * data[o + 3], data[o + 2], .35 * data[o + 3]]; }
    for (const [id, x, y, z, r] of SEA_VISTAS) yield [id, id, x, y, z, r];
  }
  function update(dt) {
    if ((timer -= dt) > 0) return;
    const step = .12 - timer; timer = .12;
    const o = camera.position; d.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const seen = new Map(), v = new V();
    for (const [id, key, x, y, z, r] of candidates()) {
      const e = SEA_ATLAS_BY.get(id), rec = RegionRecord.atlas.get(id);
      if (!e || rec && (rec.photo || tried.has(id)) || seen.has(id)) continue;
      v.set(x, y, z); const l = v.distanceTo(o); if (l > e.reach + r) continue;
      const cos = l < r ? 1 : v.clone().sub(o).dot(d) / l; if (Math.acos(clamp(cos, -1, 1)) > .13 + Math.atan(r * .8 / l)) continue;
      if (!lit(v) || l > r + 1 && !clear(o, v)) continue;
      seen.set(id, key);
    }
    for (const id of watch.keys()) if (!seen.has(id)) watch.delete(id);
    const fresh = [];
    for (const id of seen.keys()) { const t = (watch.get(id) || 0) + step; watch.set(id, t); if (t >= .5) fresh.push(id); }
    if (!fresh.length) return;
    const depth = Math.round(Math.max(0, -o.y) * 10) / 10;
    for (const id of fresh) {
      watch.delete(id); tried.add(id);
      if (!RegionRecord.add('atlas', { id, depth, date: Date.now(), photo: null })) continue;
      const e = SEA_ATLAS_BY.get(id); notice('atlas', seal(e), bi(...e.name)); SeaCareer.collected();
    }
    PhotoLab.take(photo => { for (const id of fresh) RegionRecord.photo(id, photo); });
  }
  function open(paused = false) {
    const found = RegionRecord.atlas, groups = [bi('鱼与巨兽', 'Fish & giants'), bi('珊瑚与底栖', 'Reef life'), bi('景观', 'Places')], size = 5;
    let cur = SEA_ATLAS_BY.get([...found.keys()].at(-1)) || SEA_ATLAS[0];
    const html = `<section class="atlasIndex"><header><h2>${bi('海洋图鉴', 'Sea Atlas')}</h2><button type="button" id="setClose">${bi('返回', 'Back')}</button></header>
      <div class="atlasStats"><span>${bi('已点亮', 'Recorded')}　${found.size} / ${SEA_ATLAS.length}</span><progress value="${found.size}" max="${SEA_ATLAS.length}"></progress></div>
      <nav id="atlasTabs" aria-label="${bi('图鉴分类', 'Sections')}"></nav><div id="atlasList"></div>
      <footer><button id="atlasPrev" aria-label="${bi('上一页', 'Previous')}">‹</button><span id="atlasPage"></span><button id="atlasNext" aria-label="${bi('下一页', 'Next')}">›</button></footer></section><article class="atlasLeaf" id="atlasLeaf" aria-live="polite"></article>`;
    if (paused) openFromPause(html, 'journal'); else openPanel(html, null, 'journal');
    const no = e => String(e.index + 1).padStart(2, '0');
    function render() {
      const list = SEA_ATLAS.filter(e => e.group === cur.group), page = Math.floor(list.indexOf(cur) / size), pages = Math.ceil(list.length / size);
      $('atlasTabs').innerHTML = groups.map((t, i) => { const a = SEA_ATLAS.filter(e => e.group === i); return `<button aria-pressed="${cur.group === i}">${t} <small>${a.filter(e => found.has(e.id)).length}/${a.length}</small></button>`; }).join('');
      [...$('atlasTabs').children].forEach((el, i) => { el.onclick = () => pick(SEA_ATLAS.find(e => e.group === i)); });
      const rows = list.slice(page * size, (page + 1) * size);
      $('atlasList').innerHTML = rows.map(e => `<button aria-pressed="${e === cur}" class="${found.has(e.id) ? 'lit' : ''}">${found.has(e.id) ? seal(e) : `<i class="seal blank"><u>${no(e)}</u></i>`}<b>${found.has(e.id) ? bi(...e.name) : '？？？'}</b><small>${bi(...e.home)}</small></button>`).join('');
      [...$('atlasList').children].forEach((el, i) => { el.onclick = () => pick(rows[i]); });
      $('atlasPage').textContent = `${page + 1}　/　${pages}`; $('atlasPrev').disabled = !page; $('atlasNext').disabled = page + 1 === pages;
      $('atlasPrev').onclick = () => pick(list[(page - 1) * size]); $('atlasNext').onclick = () => pick(list[(page + 1) * size]);
      const r = found.get(cur.id);
      $('atlasLeaf').innerHTML = `<div class="atlasCode">SEA NOTES　 /　 ${no(cur)} <span>${r ? bi('已点亮', 'Recorded') : bi('待发现', 'Unseen')}</span></div><h2>${r ? seal(cur) : ''}${r ? bi(...cur.name) : cur.group === 2 ? bi('未知景观', 'Unknown place') : bi('未知生物', 'Unknown life')}</h2>
        <figure>${r?.photo ? `<img src="${r.photo}" alt="${bi(...cur.name)}">` : atlasSketch()}<figcaption>${r ? bi('初见', 'First seen') + `　${r.depth.toFixed(1)} m` : bi('寻找线索', 'Where to look')}　·　${bi(...cur.home)}</figcaption></figure>
        <p>${r ? bi(...cur.note) : bi('靠近并注视同一个目标 <b>0.5 秒</b>即可点亮。明亮的水里不用开灯，洞里和深处要先照亮它。', 'Get close and keep looking at it for <b>half a second</b>. In bright water you need no lamp. In caves and at depth, light it first.')}</p>${r?.date ? `<small>${new Date(r.date).toLocaleDateString()}</small>` : ''}`;
      $('atlasLeaf').scrollTop = 0;
    }
    function pick(e) { cur = e; render(); }
    render();
  }
  return { update, open, notice, warm, reset() { watch.clear(); tried.clear(); } };
})();

// 浮雕章：由模型的深度图压成，贴图在 ocean/assets/seals。没有贴图时用编号圆章代替
const SeaSeals = {
  ready: {},
  async load() {
    for (const [k, cols, rows] of [['bio', 10, 6], ['medal', 4, 2]]) if (SeaPack.has(`seals/${k}.webp`)) this.ready[k] = { url: URL.createObjectURL(new Blob([await SeaPack.bytes(`seals/${k}.webp`)], { type: 'image/webp' })), cols, rows };
  },
  art(sheet, i, cls = 'seal') {
    const s = this.ready[sheet];
    return s ? `<i class="${cls}" aria-hidden="true" style="background-image:url(${s.url});background-size:${s.cols * 100}% ${s.rows * 100}%;background-position:${i % s.cols / (s.cols - 1) * 100}% ${Math.floor(i / s.cols) / (s.rows - 1) * 100}%"></i>` : `<i class="${cls} blank"><u>${String(i + 1).padStart(2, '0')}</u></i>`;
  },
};
const SeaCareer = (() => {
  let run = null;
  const has = id => RegionRecord.medals.has(id);
  function earn(id) { if (game.observer || !RegionRecord.add('medals', { id, date: Date.now() })) return; const m = SEA_MEDALS.find(m => m.id === id); SeaAtlas.notice('medal', SeaSeals.art('medal', m.index, 'medal seal'), bi(...m.name)); }
  const living = () => [...RegionRecord.atlas.keys()].filter(id => SEA_ATLAS_BY.get(id)?.group < 2).length;
  const inside = (p, key, k = 1) => { const n = game.world.nodes.find(n => n.key === key); return ((p.x - n.x) / n.rx) ** 2 + ((p.y - n.y) / n.ry) ** 2 + ((p.z - n.z) / n.rz) ** 2 < k; };
  function sample(dt, p) {
    if (!run) run = { from: SEA.sailed ? -1 : game.lastCenote, tide: 0, giant: 0, storm: 0, river: 0 };
    // 鲤鱼岛溶洞：岸边的洞口 → 银沙厅 → 断崖上的任一窗口
    if (run.tide < 3) { if (run.tide === 0 && (inside(p, 'a1') || inside(p, 'a2') || inside(p, 'a4', 1.6))) run.tide = 1; else if (run.tide === 1 && inside(p, 'a5')) run.tide = 2; else if (run.tide === 2 && ['a9', 'a11', 'a13'].some(k => inside(p, k, 1.5))) run.tide = 3; }
    if (!run.pot && p.y < -36 && inside(p, 'k1', 1.1)) run.pot = true;
    if (run.river < 2) { if (run.river === 0 && inside(p, 'e4', 1.4)) run.river = 1; else if (run.river === 1 && inside(p, 'f5', 2)) { run.river = 2; earn('seaRiver'); } }
    if (Math.hypot(p.x - 318, p.z - 812) < 84 && p.y < -250) run.floor = true;
    if (run.giant < 15) for (const c of SeaFauna.cruisers) if (!c.gone && ['whaleshark', 'whale', 'sperm'].includes(c.def.m) && c.p.distanceTo(p) < 10 + (c.def.m === 'whaleshark' ? 4 : c.def.m === 'sperm' ? 8 * c.size : 7)) { run.giant += dt; break; }
    if (run.storm < 10 && Math.hypot(p.x - 222, p.z - 1092) < 6 && p.y < -16 && p.y > -42) run.storm += dt;
  }
  function surface(safe) {
    const r = run; run = null; if (!r || !safe || game.observer) return;
    const d = game.diver;
    if (r.from === 0 && d.maxDepth >= 8) earn('seaLeap');
    if (r.tide === 3) earn('seaTide'); if (r.pot) earn('seaPot'); if (r.giant >= 15) earn('seaRide'); if (r.storm >= 10) earn('seaStorm');
    if (r.floor && RegionRecord.atlas.has('aoe')) earn('seaGuixu');
  }
  function open() {
    const n = SEA_MEDALS.filter(m => has(m.id)).length;
    openPanel(`<div class="achievementBook"><header class="stationHead"><h2>${bi('第二水域 · 成就', 'The Second Waters')}</h2><span class="stationCode">PALAU　 /　 ${n} OF 8</span><button class="sm" id="setClose">${bi('返回', 'Back')}</button></header>
      <ul class="achievementList">${SEA_MEDALS.map((m, i) => `<li class="${has(m.id) ? 'unlocked' : 'locked'}" tabindex="0" role="button" aria-expanded="false" data-index="${i}">${SeaSeals.art('medal', i, 'medal seal' + (has(m.id) ? '' : ' sealed'))}<b>${bi(...m.name)}</b><small>${has(m.id) ? bi('已解锁', 'Unlocked') : m.id === 'seaSketch' ? Math.min(15, living()) + ' / 15' : bi('未解锁', 'Locked')}</small></li>`).join('')}</ul>
      <div class="medalTip" id="medalTip" role="tooltip" hidden></div><footer><span>${bi('洞穴的勋章收在第一水域的收藏柜里', 'Cave medals stay in the cabinet of the first waters')}</span></footer></div>`, null, 'cabinet');
    const book = document.querySelector('.achievementBook'), tip = $('medalTip'); let owner = null;
    const hide = () => { owner?.setAttribute('aria-expanded', 'false'); owner = null; tip.hidden = true; };
    const show = el => { if (el === owner) return; hide(); owner = el; const m = SEA_MEDALS[+el.dataset.index]; tip.innerHTML = `<div>${bi(...m.note)}</div>`; tip.hidden = false; el.setAttribute('aria-expanded', 'true');
      const b = book.getBoundingClientRect(), t = el.getBoundingClientRect(); tip.style.left = clamp(t.left - b.left + (t.width - tip.offsetWidth) / 2, 0, b.width - tip.offsetWidth) + 'px'; tip.style.top = clamp(t.top - b.top > tip.offsetHeight + 6 ? t.top - b.top - tip.offsetHeight - 6 : t.bottom - b.top + 6, 0, b.height - tip.offsetHeight) + 'px'; };
    for (const el of book.querySelectorAll('li')) { el.onpointerenter = e => { if (e.pointerType === 'mouse') show(el); }; el.onpointerleave = e => { if (e.pointerType === 'mouse' && owner === el) hide(); }; el.onfocus = () => { if (el.matches(':focus-visible')) show(el); }; el.onblur = () => { if (owner === el) hide(); }; el.onclick = () => show(el); }
  }
  return { sample, surface, open, earn, collected() { if (living() >= 15) earn('seaSketch'); }, reset() { run = null; }, get run() { return run; } };
})();
if (SEA) Object.assign(SEA, { openAtlas: paused => SeaAtlas.open(paused), openMedals: () => SeaCareer.open() });
