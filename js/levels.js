// 关卡数据：5 个世界 × 10 关 = 50 关。想调难度改这里就行。
// sky0 / sky1：该世界起点 / 终点的天空渐变 [底部, 顶部]；hue / step：方块起始色相与每层变化
export const WORLDS = [
  { id: "dawn", name: "晨曦草原", desc: "微风、草地和第一缕阳光", sky0: ["#ffe6c9", "#a9d6ff"], sky1: ["#ffd3df", "#6fa6ff"], hue: 195, step: 5, ground: "#8fd16a", rock: "#b49a82", deco: "pine", stars: false },
  { id: "coral", name: "珊瑚海湾", desc: "潮水起落，节奏忽快忽慢", sky0: ["#d4fff2", "#62c8e6"], sky1: ["#ffd0e2", "#4b8fe2"], hue: 168, step: 6, ground: "#f3d9a4", rock: "#c49a7a", deco: "palm", stars: false },
  { id: "dusk", name: "黄昏沙丘", desc: "侧风会把方块吹偏", sky0: ["#ffd79a", "#ff9b84"], sky1: ["#ff9f8f", "#6c4ea8"], hue: 32, step: -4, ground: "#e9b56c", rock: "#b07a52", deco: "cactus", stars: false },
  { id: "aurora", name: "极光雪原", desc: "方块在风雪里若隐若现", sky0: ["#bcd6ff", "#3b509c"], sky1: ["#7af0c6", "#161b46"], hue: 172, step: 7, ground: "#eef4ff", rock: "#8796b8", deco: "snowpine", stars: true },
  { id: "galaxy", name: "星河之巅", desc: "收缩、限时，终极考验", sky0: ["#5b47a0", "#151036"], sky1: ["#ff86bf", "#06050f"], hue: 268, step: 8, ground: "#7a68c0", rock: "#3d3270", deco: "crystal", stars: true },
];

export const MOD_INFO = {
  random: { icon: "🔀", name: "随机方向", desc: "方块会从任意一侧出发，别凭习惯点。" },
  pulse: { icon: "〰️", name: "忽快忽慢", desc: "方块的速度会像潮水一样忽快忽慢，看准节奏再点。" },
  wind: { icon: "🌬️", name: "侧风", desc: "方块落下时会被风吹偏。箭头显示风向，越长风越大，提前留好余量。" },
  blink: { icon: "👻", name: "若隐若现", desc: "移动中的方块会时不时隐身，靠节奏感判断它的位置。" },
  shrink: { icon: "🔻", name: "收缩", desc: "每叠一层，方块都会自动缩小一点。多拿「完美」把它长回来。" },
  timer: { icon: "⏱️", name: "限时", desc: "要在倒计时结束前叠到目标高度，别犹豫太久。" },
};

const NAMES = [
  ["初次叠放", "微风轻拂", "小试身手", "晨露", "草尖上", "起风了", "半山腰", "云朵边", "彩虹桥", "晨曦之巅"],
  ["浅滩", "潮汐", "浪花节拍", "珊瑚礁", "窄窄的码头", "海鸥盘旋", "深蓝", "漩涡", "灯塔下", "海湾之王"],
  ["沙丘", "热浪", "侧风", "驼铃", "海市蜃楼", "风向标", "沙暴前夜", "落日", "风之谷", "黄昏之巅"],
  ["初雪", "冰晶", "若隐若现", "极光", "雪原狼", "冻雾", "幽影", "冰川", "北极星", "极光之冠"],
  ["星尘", "月面", "倒数", "流星雨", "坍缩", "黑洞边缘", "星座", "银河", "超新星", "星河之巅"],
];
const MODS = [
  [[], [], [], [], [], ["random"], [], ["random"], [], ["random"]],
  [[], ["pulse"], ["pulse"], [], ["pulse"], ["pulse", "random"], ["pulse"], [], ["pulse", "random"], ["pulse", "random"]],
  [[], ["wind"], ["wind"], ["pulse"], ["wind"], ["wind", "random"], ["wind", "pulse"], ["wind"], ["wind", "pulse"], ["wind", "pulse", "random"]],
  [[], ["blink"], ["blink"], ["wind"], ["blink"], ["blink", "pulse"], ["blink"], ["blink", "wind"], ["blink", "random"], ["blink", "wind", "pulse"]],
  [["shrink"], ["timer"], ["shrink"], ["timer", "pulse"], ["shrink", "wind"], ["timer", "blink"], ["shrink", "pulse"], ["timer", "wind", "random"], ["shrink", "blink"], ["shrink", "timer", "wind", "pulse"]],
];

export const LEVELS = [];
WORLDS.forEach((w, wi) => {
  for (let i = 0; i < 10; i++) {
    const h = 8 + wi * 3 + i;
    const mods = MODS[wi][i];
    LEVELS.push({
      id: LEVELS.length + 1, world: wi, idx: i, name: NAMES[wi][i], mods,
      h,                                              // 目标层数
      speed: +(2.6 + wi * 0.35 + i * 0.1).toFixed(2), // 初始速度（单位/秒）
      acc: +(0.02 + wi * 0.006).toFixed(3),           // 每层加速
      w: i === 4 || i === 8 ? 2.4 : 3,                // 起始宽度（第 5、9 关更窄）
      tol: +(0.14 - wi * 0.012).toFixed(3),           // 「完美」判定误差
      wind: 0.14 + wi * 0.03,                         // 最大风偏
      time: mods.includes("timer") ? Math.round(h * (2.7 - wi * 0.1)) : 0,
      p2: Math.ceil(h * 0.2), p3: Math.ceil(h * 0.45), // 两星 / 三星需要的完美次数
    });
  }
});

// 难度预设：在设置里切换，按倍率作用到所有关卡和无尽模式，不用改上面的关卡表
// speed 初始速度、acc 每层加速、tol 完美误差、wind 风力、time 限时 的倍率；grow 连续几次完美后方块变大（0 = 不变大）
export const DIFFICULTY = [
  { id: "easy", name: "轻松", desc: "速度慢、完美判定宽松、限时更长，适合放松", speed: 0.8, acc: 0.7, tol: 1.5, wind: 0.6, time: 1.3, grow: 2 },
  { id: "normal", name: "标准", desc: "推荐难度", speed: 1, acc: 1, tol: 1, wind: 1, time: 1, grow: 3 },
  { id: "hard", name: "困难", desc: "更快、判定更严、风更大", speed: 1.15, acc: 1.2, tol: 0.8, wind: 1.2, time: 0.9, grow: 3 },
  { id: "hardcore", name: "硬核", desc: "又快又严，完美也不会变大", speed: 1.3, acc: 1.4, tol: 0.6, wind: 1.4, time: 0.8, grow: 0 },
];

export const ENDLESS = { speed: 2.8, acc: 0.03, w: 3, tol: 0.12, mods: [], maxSpeed: 7.5 };
