export const WIDTH = 1080;
export const HEIGHT = 1920;
export const DURATION_MS = 10000;
export const COLORS = Object.freeze({ bg: "#111111", paper: "#F2F0EB", red: "#D92D32", gray: "#777777" });

const clamp = (v, a=0, b=1) => Math.min(b, Math.max(a, v));
const easeOut = (v) => 1 - Math.pow(1 - clamp(v), 3);
const easeInOut = (v) => v < .5 ? 4*v*v*v : 1 - Math.pow(-2*v+2,3)/2;

function text(ctx, value, x, y, size, color=COLORS.paper, weight=900, align="left") {
  ctx.save();
  ctx.font = `${weight} ${size}px Impact, "Arial Narrow", "Helvetica Neue", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
  ctx.restore();
}
function tracking(ctx, value, x, y, size, color=COLORS.gray, spacing=5) {
  ctx.save();
  ctx.font = `600 ${size}px "Courier New", monospace`;
  ctx.fillStyle = color;
  let cursor=x;
  for (const char of value) { ctx.fillText(char,cursor,y); cursor += ctx.measureText(char).width + spacing / WIDTH; }
  ctx.restore();
}
function rule(ctx, y, color=COLORS.gray, alpha=.45) {
  ctx.save(); ctx.globalAlpha=alpha; ctx.fillStyle=color; ctx.fillRect(.067,y,.866,.0012); ctx.restore();
}
function revealText(ctx, value, x, y, size, progress, color=COLORS.paper) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x-8,y-size,Math.max(0,936*clamp(progress)),size+30);
  ctx.clip();
  text(ctx,value,x,y,size,color);
  ctx.restore();
}

export function renderFrame(ctx, timeMs) {
  const t = clamp(Number(timeMs)||0, 0, DURATION_MS) / 1000;
  ctx.save();
  ctx.setTransform(WIDTH,0,0,HEIGHT,0,0);
  ctx.fillStyle=COLORS.bg;
  ctx.fillRect(0,0,1,1);
  ctx.restore();
  ctx.save();
  ctx.scale(WIDTH,HEIGHT);
  // Restrict all composition coordinates to normalized 0..1.
  tracking(ctx,"UNSOLICITED.",.067,.067,.011,COLORS.paper,1.2);
  tracking(ctx,"OPINIONS DEPARTMENT",.067,.09,.008,COLORS.gray,1.0);
  tracking(ctx, String(Math.min(10,Math.floor(t)+1)).padStart(2,"0")+" / 10",.933,.067,.008,COLORS.gray,1.0);
  rule(ctx,.112);

  if (t < 1.2) {
    const p=easeOut(t/.55);
    ctx.globalAlpha=p;
    tracking(ctx,"A PUBLIC SERVICE ANNOUNCEMENT",.067,.43,.011,COLORS.red,1.2);
    text(ctx,"KITA PERLU",.067,.54,.105,COLORS.paper);
    text(ctx,"NGOMONGIN",.067,.65,.105,COLORS.paper);
    text(ctx,"INI.",.067,.76,.16,COLORS.red);
    ctx.globalAlpha=1;
  } else if (t < 3.35) {
    const p=easeOut((t-1.2)/.7);
    tracking(ctx,"THE PHRASE OF THE DAY",.067,.29,.011,COLORS.red,1.3);
    revealText(ctx,"IN THIS",.067,.48,.18,p);
    revealText(ctx,"ECONOMY?",.067,.68,.18,easeOut((t-1.45)/.75));
    rule(ctx,.76,COLORS.red,.9);
    tracking(ctx,"DIPAKAI LAGI. DAN LAGI.",.067,.81,.009,COLORS.gray,1.1);
  } else if (t < 6.55) {
    tracking(ctx,"KAMUS KLISE MODERN / 001",.067,.25,.01,COLORS.red,1.1);
    const words=["SEMUA HAL","JADI ALASAN","BUAT BILANG:"];
    words.forEach((w,i)=>{
      const start=3.35+i*.48;
      const p=easeOut((t-start)/.42);
      ctx.save(); ctx.globalAlpha=p;
      ctx.translate((1-p)*-.035,0);
      text(ctx,w,.067,.43+i*.135,.088,COLORS.paper);
      ctx.restore();
    });
    if(t>5.1){const p=easeOut((t-5.1)/.35);ctx.globalAlpha=p;text(ctx,"IN THIS ECONOMY.",.067,.82,.05,COLORS.red);ctx.globalAlpha=1;}
  } else if (t < 8.15) {
    tracking(ctx,"CONTOH PENGGUNAAN",.067,.28,.011,COLORS.gray,1.2);
    const p=easeOut((t-6.55)/.45);
    ctx.globalAlpha=p;
    text(ctx,"BAHKAN",.067,.47,.105,COLORS.paper);
    text(ctx,"DISKON",.067,.59,.16,COLORS.paper);
    text(ctx,"SABUN CUCI.",.067,.73,.105,COLORS.red);
    ctx.globalAlpha=1;
    rule(ctx,.81);
  } else {
    const p=easeInOut((t-8.15)/.45);
    ctx.globalAlpha=p;
    ctx.fillStyle=COLORS.red;ctx.fillRect(.067,.31,.018,.42);
    text(ctx,"KADANG",.11,.43,.075,COLORS.paper);
    text(ctx,"BUKAN",.11,.53,.075,COLORS.paper);
    text(ctx,"EKONOMI.",.11,.65,.105,COLORS.red);
    tracking(ctx,"CUMA KAMU KEBANYAKAN KOMENTAR.",.11,.76,.009,COLORS.paper,1.05);
    ctx.globalAlpha=1;
  }

  rule(ctx,.91);
  tracking(ctx,"EVERYONE HAS AN OPINION.",.067,.945,.008,COLORS.gray,1);
  tracking(ctx,"NOT EVERY OPINION DESERVES A MIC.",.067,.963,.008,COLORS.gray,1);
  ctx.restore();
}

export function sceneAt(timeMs) {
  const t=Math.max(0,Math.min(DURATION_MS,Number(timeMs)||0));
  if(t<1200)return "opening";
  if(t<3350)return "mask-reveal";
  if(t<6550)return "word-stagger";
  if(t<8150)return "hard-cut";
  return "punchline-hold";
}
