#!/bin/bash
# 在服务器上运行：装内存参数，并把很少用的三个服务改为按需启动。不重启 v39、帕劳和信箱。
# 同目录需要 memory.conf、ondemand.cjs、trim.cjs。
set -eu
cd "$(dirname "$0")"
S=/etc/systemd/system; O=/opt/cave-rooms/server
install -m644 ondemand.cjs trim.cjs $O/
for u in cave-rooms cave-rooms-v36 cave-rooms-v39 cave-rooms-palau cave-pace cave-feedback; do
  install -D -m644 memory.conf $S/$u.service.d/10-memory.conf
done
# 旧版房间里还有房间，或有结果等房主来领时，不能退出。
for f in $O/rooms.cjs /opt/cave-rooms/v36/server/rooms.cjs; do
  grep -q caveBusy $f || sed -i 's/^  const results = new Map()$/&\n  globalThis.caveBusy = () => rooms.size > 0 || results.size > 0/' $f
  grep -q caveBusy $f; /opt/cave-rooms/node --check $f
done
lazy() { # 服务名 端口 程序
  printf '[Service]\nExecStart=\nExecStart=/opt/cave-rooms/node -r %s/ondemand.cjs %s\nRestart=on-failure\n' $O "$3" > $S/$1.service.d/20-ondemand.conf
  printf '[Unit]\nDescription=%s on demand\n[Socket]\nListenStream=127.0.0.1:%s\n[Install]\nWantedBy=sockets.target\n' $1 $2 > $S/$1.socket
}
lazy cave-rooms 18741 $O/rooms.cjs
lazy cave-rooms-v36 18742 /opt/cave-rooms/v36/server/rooms.cjs
lazy cave-pace 18745 /opt/cave-rooms/palau/server/pace.cjs
systemctl daemon-reload
for x in cave-rooms:18741 cave-rooms-v36:18742 cave-pace:18745; do
  u=${x%:*}; p=${x#*:}
  if ss -Htn state established | awk '{print $3}' | grep -q ":$p\$"; then echo "$u 有人在用，先不切换，稍后重跑"; continue; fi
  systemctl stop $u.service; systemctl enable -q --now $u.socket; systemctl disable -q $u.service
  echo "$u 已改为按需启动"
done
