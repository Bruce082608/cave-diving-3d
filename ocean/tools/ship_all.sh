#!/usr/bin/env bash
# 换地形的整套上线：bash ocean/tools/ship_all.sh stage|hot|say "文字"|swap
# stage 限速传到服务器 /root/shipNN/new，不碰线上；say 给帕劳里的人发聊天提醒；swap 先提示断线，再备份、清空旧地形的共探存档、换上新版。
# 平时一律用 hot（用户要求：更新不能影响正在玩的人）。只有换地形才用 say 和 swap，而且要先得到用户同意。
# 只重启 cave-rooms-palau，不碰 cave-rooms-v39。
# 地形没变时 swap 会自己认出来：共探存档照留，也不重启服务，只请在线的人重新进入。
set -euo pipefail
cd "$(dirname "$0")/../.."
HOST=${CAVE_HOST:?先设好 CAVE_HOST，例如 root@服务器}; N=${SHIP:?先设好 SHIP，即期号}; D=/root/ship$N
case "$1" in
stage)
  grep -q "SEA_EDITION" ocean/out/event/index.html && { echo '帕劳网页没有压缩过，先跑 node ocean/tools/event.cjs'; exit 1; }
  T=$(mktemp -d); mkdir -p $T/{home,event,srv}
  cp web/index.html $T/home/; gzip -9 -c web/index.html > $T/home/index.html.gz
  cp -r ocean/out/event/. $T/event/
  cp ocean/server/palau.json ocean/tools/notice.cjs $T/srv/
  # 素材按内容命名，服务器上已有同名同大小的不再传
  ssh -o BatchMode=yes $HOST 'cd /var/www/cave_event/pack && stat -c "%n %s" *' > $T.have
  (cd $T/event/pack; ls > $T.list; stat -c '%n %s' * | tr -d '\r' | sort | comm -12 - <(sort $T.have) | cut -d' ' -f1 | xargs -r rm -f); mv $T.list $T/srv/packs.txt; rm $T.have; echo 要传的素材 $(ls $T/event/pack | wc -l)
  tar -C $T -cf $T.tar .; ssh -o BatchMode=yes $HOST "mkdir -p $D; rm -f $D/new.tar"; scp -q -l 6000 $T.tar $HOST:$D/new.tar
  ssh -o BatchMode=yes $HOST "set -e; cd $D; rm -rf new; mkdir new; tar -xf new.tar -C new; rm new.tar; mkdir -p new/event/pack; tr -d '\\r' < new/srv/packs.txt | while read f; do [ -e new/event/pack/\$f ] || cp /var/www/cave_event/pack/\$f new/event/pack/; done; [ \$(ls new/event/pack | wc -l) = \$(grep -c . new/srv/packs.txt) ]; chown -R root:root new; chmod -R u=rwX,go=rX new; du -sh new/*; md5sum new/home/index.html new/event/index.html new/srv/palau.json"
  md5sum web/index.html ocean/out/event/index.html ocean/server/palau.json; rm -rf $T $T.tar;;
say) ssh -o BatchMode=yes $HOST "/opt/cave-rooms/node $D/new/srv/notice.cjs \$(systemctl show -p MainPID --value cave-rooms-palau) 9229 say '$2'";;
swap)
  ssh -o BatchMode=yes $HOST "D=$D bash -s" <<'R'
set -euo pipefail
S=/var/lib/private/cave-rooms-palau; P=$D/prev; mkdir -p $P
[ -e $P/home ] || { cp -a /var/www/cave_diving $P/home; cp -a /var/www/cave_event $P/event; cp -a /opt/cave-rooms/palau/map.json $P/map.json; }
/opt/cave-rooms/node $D/new/srv/notice.cjs $(systemctl show -p MainPID --value cave-rooms-palau) 9229 close '因游戏更新，你已掉线，请刷新后重新进入帕劳' || true
sleep 3
SAME=0; cmp -s $D/new/srv/palau.json /opt/cave-rooms/palau/map.json && SAME=1
if [ $SAME = 0 ]; then systemctl stop cave-rooms-palau; mkdir -p $P/db; mv $S/common.sqlite* $P/db/; install -m644 $D/new/srv/palau.json /opt/cave-rooms/palau/map.json; fi
W=/var/www/cave_event; rm -rf $W.new; cp -a $D/new/event $W.new; mv $W $W.old; mv $W.new $W; rm -rf $W.old
for f in index.html index.html.gz; do install -m644 $D/new/home/$f /var/www/cave_diving/$f.new; done; mv /var/www/cave_diving/index.html.gz.new /var/www/cave_diving/index.html.gz; mv /var/www/cave_diving/index.html.new /var/www/cave_diving/index.html
[ $SAME = 1 ] && echo 地形没变，存档保留 || { systemctl start cave-rooms-palau; sleep 2; }
systemctl is-active cave-rooms-palau cave-rooms-v39 cave-pace; curl -fsS http://127.0.0.1:18744/palau/event; echo; journalctl -u cave-rooms-palau -n 4 --no-pager | cut -c1-160
R
  curl -fsS https://cavediving3d.com/palau/event; echo; curl -s https://cavediving3d.com/ | md5sum; md5sum web/index.html;;
hot)
  # 热更新：只换网页，不提醒、不断开、不重启。在线的人继续玩旧页面，下次进入就是新版。旧素材包留着，旧页面还会陆续去取。
  ssh -o BatchMode=yes $HOST "D=$D bash -s" <<'R'
set -euo pipefail
cmp -s $D/new/srv/palau.json /opt/cave-rooms/palau/map.json || { echo '地形变了，不能热更新'; exit 1; }
P=$D/prev; mkdir -p $P; [ -e $P/home ] || { mkdir $P/home $P/event; cp -p /var/www/cave_diving/index.html* $P/home/; cp -p /var/www/cave_event/index.html* $P/event/; }
curl -s http://127.0.0.1:18744/palau/event; echo; A=$(systemctl show -p MainPID --value cave-rooms-palau) B=$(systemctl show -p MainPID --value cave-rooms-v39)
/opt/cave-rooms/node $D/new/srv/notice.cjs $A 9229 count
cp -n $D/new/event/pack/* /var/www/cave_event/pack/      # 先放素材，再换页面
put() { for f in index.html.gz index.html; do install -m644 $1/$f $2/$f.new; done; mv $2/index.html.gz.new $2/index.html.gz; mv $2/index.html.new $2/index.html; }
put $D/new/event /var/www/cave_event; put $D/new/home /var/www/cave_diving; sleep 3
[ $A = $(systemctl show -p MainPID --value cave-rooms-palau) ] && [ $B = $(systemctl show -p MainPID --value cave-rooms-v39) ] && echo 两个房间服务都没有重启
/opt/cave-rooms/node $D/new/srv/notice.cjs $A 9229 count; curl -s http://127.0.0.1:18744/palau/event; echo
for f in $(cat $D/new/srv/packs.txt | tr -d '\r'); do [ -s /var/www/cave_event/pack/$f ] || echo 缺素材 $f; done
R
  curl -s https://cavediving3d.com/ | md5sum; md5sum web/index.html;;
*) echo '用法见文件开头'; exit 1;;
esac
