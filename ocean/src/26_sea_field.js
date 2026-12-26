// 碰撞、寻路、布绳、灯光都问 WF。在第二水域里把它的方法整套换成海床的距离场。
if (SEA) Object.assign(WF, SEA_CODE(WORLD_CODE()));
const SEA_FIELD = !!SEA;
