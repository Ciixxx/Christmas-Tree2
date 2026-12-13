/**
 * ============================================================================
 *  梦幻极光 3D 粒子圣诞树 — 纯 WebGL 实时渲染与辉光引擎 (aurora-engine.js)
 *  零第三方库依赖、WebGL1 全平台兼容（微信 iOS/Android + 桌面 Chrome/Edge/Safari）
 *  特性：
 *   - 极光星云夜空 GLSL 着色器 + 景深微视差
 *   - 万千 GPU 粒子：渐变星尘树身 + 双螺旋极光流光带 + 底部波纹光环 + 漫天荧光雪
 *   - 龙卷螺旋汇聚入场动画 + 树顶点击脉冲能量波
 *   - 真实 3D 切面立体八角星网格 + 相机朝向衍射十字星芒（规避 ANGLE PointSize 截断）
 *   - 极光流星雨 + 环绕心愿星彗尾 + 指尖星尘涟漪小烟花
 *   - 半分辨率可分离高斯模糊 Bloom 辉光后处理（支持优雅回退直出）
 * ============================================================================
 */
(function (global) {
  "use strict";

  // ===================== 轻量列主序 4x4 矩阵与向量数学 =====================
  function mat4Perspective(out, fovRad, aspect, near, far) {
    var f = 1.0 / Math.tan(fovRad * 0.5);
    var nf = 1.0 / (near - far);
    out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
    return out;
  }

  function mat4LookAt(out, eye, target, up) {
    var zx = eye[0] - target[0];
    var zy = eye[1] - target[1];
    var zz = eye[2] - target[2];
    var zLen = Math.hypot(zx, zy, zz) || 1;
    zx /= zLen; zy /= zLen; zz /= zLen;

    var xx = up[1] * zz - up[2] * zy;
    var xy = up[2] * zx - up[0] * zz;
    var xz = up[0] * zy - up[1] * zx;
    var xLen = Math.hypot(xx, xy, xz) || 1;
    xx /= xLen; xy /= xLen; xz /= xLen;

    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function mat4Multiply(out, a, b) {
    for (var col = 0; col < 4; col++) {
      var b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
      out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function mixColor(c1, c2, t) {
    return [
      lerp(c1[0], c2[0], t),
      lerp(c1[1], c2[1], t),
      lerp(c1[2], c2[2], t)
    ];
  }

  // ===================== GLSL 着色器源码 =====================
  var PREC_HEADER =
    "#ifdef GL_FRAGMENT_PRECISION_HIGH\n" +
    "precision highp float;\n" +
    "#else\n" +
    "precision mediump float;\n" +
    "#endif\n";

  var QUAD_VS =
    "attribute vec2 aPos;\n" +
    "varying vec2 vUv;\n" +
    "void main() {\n" +
    "  vUv = aPos * 0.5 + 0.5;\n" +
    "  gl_Position = vec4(aPos, 0.0, 1.0);\n" +
    "}\n";

  // Pass 1: 梦幻极光星云夜空着色器
  var SKY_FS =
    PREC_HEADER +
    "varying vec2 vUv;\n" +
    "uniform float uTime;\n" +
    "uniform vec2 uResolution;\n" +
    "uniform vec2 uParallax;\n" +
    "uniform float uConverge;\n" +
    "uniform float uFlash;\n" +
    "\n" +
    "float hash21(vec2 p) {\n" +
    "  p = fract(p * vec2(123.34, 456.21));\n" +
    "  p += dot(p, p + 45.32);\n" +
    "  return fract(p.x * p.y);\n" +
    "}\n" +
    "\n" +
    "float noise2D(vec2 p) {\n" +
    "  vec2 i = floor(p);\n" +
    "  vec2 f = fract(p);\n" +
    "  f = f * f * (3.0 - 2.0 * f);\n" +
    "  float a = hash21(i);\n" +
    "  float b = hash21(i + vec2(1.0, 0.0));\n" +
    "  float c = hash21(i + vec2(0.0, 1.0));\n" +
    "  float d = hash21(i + vec2(1.0, 1.0));\n" +
    "  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);\n" +
    "}\n" +
    "\n" +
    "float fbm(vec2 p) {\n" +
    "  float v = 0.0;\n" +
    "  float a = 0.5;\n" +
    "  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);\n" +
    "  for (int i = 0; i < 4; i++) {\n" +
    "    v += a * noise2D(p);\n" +
    "    p = rot * p * 2.02;\n" +
    "    a *= 0.5;\n" +
    "  }\n" +
    "  return v;\n" +
    "}\n" +
    "\n" +
    "void main() {\n" +
    "  vec2 uv = vUv;\n" +
    "  float aspect = uResolution.x / max(1.0, uResolution.y);\n" +
    "  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);\n" +
    "  vec2 par = uParallax * 0.065;\n" +
    "\n" +
    "  // 1. 深邃夜空底色渐变\n" +
    "  vec3 colTop = vec3(0.015, 0.022, 0.075);\n" +
    "  vec3 colMid = vec3(0.035, 0.048, 0.145);\n" +
    "  vec3 colBot = vec3(0.055, 0.032, 0.125);\n" +
    "  vec3 sky = mix(colBot, colMid, smoothstep(0.0, 0.48, uv.y));\n" +
    "  sky = mix(sky, colTop, smoothstep(0.42, 1.0, uv.y));\n" +
    "\n" +
    "  // 2. 梦幻极光光幕（三层叠加，冰青-天蓝-紫粉交融）\n" +
    "  vec2 aUv = vec2(uv.x * 2.1 + par.x * 1.6, uv.y + par.y * 0.55);\n" +
    "  float t = uTime * 0.14;\n" +
    "\n" +
    "  // 极光波浪一：冰青天蓝主帘幕\n" +
    "  float w1 = sin(aUv.x * 2.6 + t * 1.4) * 0.09 + cos(aUv.x * 5.2 - t * 1.1) * 0.045;\n" +
    "  float curtain1 = exp(-abs(aUv.y - 0.67 - w1) * 5.6);\n" +
    "  float streak1 = fbm(vec2(aUv.x * 3.8 + t * 0.6, aUv.y * 1.8 - t * 0.25));\n" +
    "  curtain1 *= smoothstep(0.22, 0.82, streak1) * smoothstep(0.28, 0.62, aUv.y);\n" +
    "\n" +
    "  // 极光波浪二：星云紫粉上层流光\n" +
    "  float w2 = sin(aUv.x * 2.1 - t * 1.2 + 1.4) * 0.11 + sin(aUv.x * 4.7 + t * 0.9) * 0.04;\n" +
    "  float curtain2 = exp(-abs(aUv.y - 0.75 - w2) * 4.8);\n" +
    "  float streak2 = fbm(vec2(aUv.x * 4.4 - t * 0.55 + 3.1, aUv.y * 2.1 + t * 0.2));\n" +
    "  curtain2 *= smoothstep(0.25, 0.85, streak2) * smoothstep(0.32, 0.72, aUv.y);\n" +
    "\n" +
    "  // 极光波浪三：柔和背景星云雾霭\n" +
    "  float mist = fbm(vec2(p.x * 1.6 + par.x * 2.0 + t * 0.22, p.y * 1.6 + par.y * 1.2 - t * 0.12));\n" +
    "  float centerGlow = exp(-dot(p - vec2(par.x * 0.4, -0.04 + par.y * 0.3), p - vec2(par.x * 0.4, -0.04 + par.y * 0.3)) * 2.6);\n" +
    "\n" +
    "  vec3 auroraCyan = vec3(0.14, 0.78, 0.76);\n" +
    "  vec3 auroraBlue = vec3(0.20, 0.56, 0.96);\n" +
    "  vec3 auroraViolet = vec3(0.62, 0.30, 0.94);\n" +
    "  vec3 auroraPink = vec3(0.92, 0.38, 0.72);\n" +
    "\n" +
    "  vec3 band1Col = mix(auroraCyan, auroraBlue, clamp((aUv.y - 0.55) * 3.0, 0.0, 1.0));\n" +
    "  vec3 band2Col = mix(auroraViolet, auroraPink, clamp((aUv.y - 0.62) * 3.2, 0.0, 1.0));\n" +
    "\n" +
    "  float auroraBoost = 0.72 + 0.32 * uConverge + uFlash * 0.35;\n" +
    "  sky += band1Col * curtain1 * 0.42 * auroraBoost;\n" +
    "  sky += band2Col * curtain2 * 0.36 * auroraBoost;\n" +
    "  sky += mix(auroraBlue, auroraViolet, mist) * centerGlow * (0.14 + 0.14 * uConverge) * (0.65 + 0.5 * mist);\n" +
    "\n" +
    "  // 3. 两层深空闪烁星辰\n" +
    "  vec2 sUv1 = (uv + par * 0.55) * vec2(aspect * 56.0, 56.0);\n" +
    "  vec2 g1 = floor(sUv1);\n" +
    "  vec2 f1 = fract(sUv1) - 0.5;\n" +
    "  float r1 = hash21(g1);\n" +
    "  if (r1 > 0.91) {\n" +
    "    vec2 off = vec2(hash21(g1 + 17.3) - 0.5, hash21(g1 + 39.7) - 0.5) * 0.65;\n" +
    "    float d = length(f1 - off);\n" +
    "    float tw = 0.55 + 0.45 * sin(uTime * (1.8 + r1 * 3.0) + r1 * 50.0);\n" +
    "    float star = exp(-d * d * 55.0) * tw * smoothstep(0.12, 0.45, uv.y);\n" +
    "    vec3 starCol = mix(vec3(0.75, 0.90, 1.0), vec3(1.0, 0.85, 0.98), fract(r1 * 23.1));\n" +
    "    sky += starCol * star * 0.85;\n" +
    "  }\n" +
    "\n" +
    "  vec2 sUv2 = (uv + par * 0.95) * vec2(aspect * 28.0, 28.0);\n" +
    "  vec2 g2 = floor(sUv2);\n" +
    "  vec2 f2 = fract(sUv2) - 0.5;\n" +
    "  float r2 = hash21(g2 + 91.1);\n" +
    "  if (r2 > 0.955) {\n" +
    "    vec2 off2 = vec2(hash21(g2 + 11.4) - 0.5, hash21(g2 + 63.2) - 0.5) * 0.6;\n" +
    "    float d2 = length(f2 - off2);\n" +
    "    float tw2 = 0.5 + 0.5 * sin(uTime * (1.2 + r2 * 2.5) + r2 * 80.0);\n" +
    "    float star2 = exp(-d2 * d2 * 38.0) * tw2;\n" +
    "    sky += vec3(0.88, 0.93, 1.0) * star2 * 0.72;\n" +
    "  }\n" +
    "\n" +
    "  gl_FragColor = vec4(sky, 1.0);\n" +
    "}\n";

  // Pass 2: 3D 圣诞树粒子系统着色器（龙卷螺旋汇聚 + 螺旋流光 + 波纹光环 + 荧光飘雪 + 脉冲彩蛋）
  var TREE_VS =
    "precision highp float;\n" +
    "attribute vec3 aScatterPos;\n" +
    "attribute vec3 aTargetPos;\n" +
    "attribute vec3 aColor;\n" +
    "attribute vec4 aMeta; // x: baseSize, y: seed, z: layerId(0 tree, 1 ribbon, 2 ring, 3 snow), w: heightNorm\n" +
    "\n" +
    "uniform mat4 uViewProj;\n" +
    "uniform mat4 uView;\n" +
    "uniform float uTime;\n" +
    "uniform float uConverge;\n" +
    "uniform float uPixelRatio;\n" +
    "uniform float uPulseProgress;\n" +
    "\n" +
    "varying vec3 vColor;\n" +
    "varying float vAlpha;\n" +
    "varying float vLayer;\n" +
    "\n" +
    "void main() {\n" +
    "  float baseSize = aMeta.x;\n" +
    "  float seed = aMeta.y;\n" +
    "  float layer = aMeta.z;\n" +
    "  float hNorm = aMeta.w;\n" +
    "\n" +
    "  // 1. 开场漫天游离星尘飘动\n" +
    "  float driftAngle = uTime * (0.09 + seed * 0.06) + seed * 6.2831;\n" +
    "  float ca = cos(driftAngle * 0.35);\n" +
    "  float sa = sin(driftAngle * 0.35);\n" +
    "  vec3 scatterPos = vec3(\n" +
    "    aScatterPos.x * ca - aScatterPos.z * sa,\n" +
    "    aScatterPos.y + sin(uTime * 0.65 + seed * 12.0) * 0.22,\n" +
    "    aScatterPos.x * sa + aScatterPos.z * ca\n" +
    "  );\n" +
    "\n" +
    "  // 2. 成型后目标位置动态细节\n" +
    "  vec3 targetPos = aTargetPos;\n" +
    "  float extraGlow = 1.0;\n" +
    "  float sizeMul = 1.0;\n" +
    "\n" +
    "  if (layer < 0.5) {\n" +
    "    // 树身星尘微呼吸律动\n" +
    "    float breath = sin(uTime * 1.45 + hNorm * 6.5 + seed * 10.0) * 0.018;\n" +
    "    targetPos.xz *= (1.0 + breath);\n" +
    "    float tw = 0.62 + 0.45 * sin(uTime * (2.2 + seed * 3.8) + seed * 40.0);\n" +
    "    extraGlow = tw;\n" +
    "  } else if (layer < 1.5) {\n" +
    "    // 双螺旋极光流光带：沿树身盘旋向上的流光波\n" +
    "    float flowWave = fract(hNorm * 2.1 - uTime * 0.38 + (seed > 0.5 ? 0.5 : 0.0));\n" +
    "    float crest = smoothstep(0.62, 0.96, flowWave) * smoothstep(1.0, 0.94, flowWave);\n" +
    "    extraGlow = 0.85 + crest * 1.55 + 0.22 * sin(uTime * 4.0 + seed * 25.0);\n" +
    "    sizeMul = 1.0 + crest * 0.65;\n" +
    "    targetPos.y += sin(uTime * 2.0 + hNorm * 12.0) * 0.015;\n" +
    "  } else if (layer < 2.5) {\n" +
    "    // 底部星空同心波纹光环：持续向外扩散的涟漪起伏\n" +
    "    float rad = length(targetPos.xz);\n" +
    "    float wave = sin(rad * 4.4 - uTime * 2.25);\n" +
    "    targetPos.y += wave * 0.055;\n" +
    "    extraGlow = 0.62 + 0.48 * (wave * 0.5 + 0.5);\n" +
    "  } else {\n" +
    "    // 漫天荧光雪花：在三维空间中缓缓飘落并随微风摆动\n" +
    "    float fallSpan = 7.4;\n" +
    "    float yShift = mod(targetPos.y + 2.8 - uTime * (0.28 + seed * 0.24), fallSpan) - 2.8;\n" +
    "    targetPos.y = yShift;\n" +
    "    targetPos.x += sin(uTime * 0.7 + seed * 19.0) * 0.26;\n" +
    "    targetPos.z += cos(uTime * 0.6 + seed * 15.0) * 0.26;\n" +
    "    float fadeEdge = smoothstep(-2.8, -2.0, yShift) * smoothstep(4.6, 3.6, yShift);\n" +
    "    extraGlow = fadeEdge * (0.55 + 0.45 * sin(uTime * 2.5 + seed * 30.0));\n" +
    "  }\n" +
    "\n" +
    "  // 3. 龙卷螺旋汇聚动画（自下而上依次收束，旋转汇聚）\n" +
    "  vec3 finalPos;\n" +
    "  float convergeFlare = 0.0;\n" +
    "  if (layer > 2.5) {\n" +
    "    // 雪花在开场与汇聚态均温柔飘落\n" +
    "    finalPos = mix(scatterPos, targetPos, smoothstep(0.0, 0.8, uConverge));\n" +
    "  } else {\n" +
    "    float stagger = hNorm * 0.36 + seed * 0.08;\n" +
    "    float localT = clamp((uConverge * 1.44 - stagger), 0.0, 1.0);\n" +
    "    float p = 1.0 - pow(1.0 - localT, 3.0);\n" +
    "    vec3 interp = mix(scatterPos, targetPos, p);\n" +
    "    // 汇聚过程中的龙卷旋涡扭转\n" +
    "    float swirl = (1.0 - p) * localT * (9.5 + seed * 3.5);\n" +
    "    float cs = cos(swirl);\n" +
    "    float ss = sin(swirl);\n" +
    "    finalPos = vec3(\n" +
    "      interp.x * cs - interp.z * ss,\n" +
    "      interp.y + sin(localT * 3.14159) * 0.35,\n" +
    "      interp.x * ss + interp.z * cs\n" +
    "    );\n" +
    "    convergeFlare = sin(localT * 3.14159) * 0.85;\n" +
    "  }\n" +
    "\n" +
    "  // 4. 点击树顶八角星触发的自顶向下极光能量脉冲波\n" +
    "  float pulseBoost = 0.0;\n" +
    "  if (uPulseProgress >= 0.0 && uPulseProgress <= 1.35 && layer < 2.5) {\n" +
    "    float waveY = 1.15 - uPulseProgress * 1.25;\n" +
    "    float distToWave = abs(hNorm - waveY);\n" +
    "    pulseBoost = exp(-distToWave * distToWave * 28.0) * smoothstep(1.35, 0.85, uPulseProgress);\n" +
    "    finalPos.xz *= (1.0 + pulseBoost * 0.06);\n" +
    "  }\n" +
    "\n" +
    "  vec4 mvPos = uView * vec4(finalPos, 1.0);\n" +
    "  gl_Position = uViewProj * vec4(finalPos, 1.0);\n" +
    "\n" +
    "  float dist = max(1.6, -mvPos.z);\n" +
    "  float ptSize = baseSize * sizeMul * (1.0 + convergeFlare * 0.45 + pulseBoost * 0.75) * uPixelRatio * (11.8 / dist);\n" +
    "  // 严控 PointSize 上限 <= 34.0，彻底避免 Windows ANGLE D3D11 64px 截断成方块\n" +
    "  gl_PointSize = clamp(ptSize, 1.5, 34.0);\n" +
    "\n" +
    "  vec3 pulseTint = mix(vec3(0.45, 0.92, 1.0), vec3(1.0, 0.62, 0.95), hNorm);\n" +
    "  vColor = mix(aColor, pulseTint, clamp(pulseBoost * 0.7 + convergeFlare * 0.35, 0.0, 0.85));\n" +
    "  vColor *= (extraGlow + convergeFlare * 0.9 + pulseBoost * 1.45);\n" +
    "  vAlpha = clamp(0.45 + 0.55 * uConverge + convergeFlare * 0.3, 0.0, 1.0);\n" +
    "  if (layer > 2.5) vAlpha *= 0.82;\n" +
    "  vLayer = layer;\n" +
    "}\n";

  var TREE_FS =
    PREC_HEADER +
    "varying vec3 vColor;\n" +
    "varying float vAlpha;\n" +
    "varying float vLayer;\n" +
    "\n" +
    "void main() {\n" +
    "  vec2 uv = gl_PointCoord - 0.5;\n" +
    "  float r2 = dot(uv, uv) * 4.0;\n" +
    "  if (r2 > 1.0) discard;\n" +
    "\n" +
    "  float core = exp(-r2 * 6.8);\n" +
    "  float halo = exp(-r2 * 2.1) * 0.48;\n" +
    "  float intensity = core + halo;\n" +
    "\n" +
    "  // 螺旋光带和树身亮点带上一点细微星芒核心白光\n" +
    "  vec3 col = vColor * intensity + vec3(0.95, 0.97, 1.0) * core * 0.35;\n" +
    "  float a = clamp(intensity * vAlpha, 0.0, 1.0);\n" +
    "  gl_FragColor = vec4(col * a, a);\n" +
    "}\n";

  // Pass 3: 树顶真实 3D 切面立体八角星网格着色器
  var STAR_MESH_VS =
    "precision highp float;\n" +
    "attribute vec3 aPos;\n" +
    "attribute vec3 aNormal;\n" +
    "\n" +
    "uniform mat4 uViewProj;\n" +
    "uniform vec3 uStarCenter;\n" +
    "uniform float uScale;\n" +
    "uniform float uRotY;\n" +
    "\n" +
    "varying vec3 vNormal;\n" +
    "varying vec3 vWorldPos;\n" +
    "varying float vRadius;\n" +
    "\n" +
    "void main() {\n" +
    "  float c = cos(uRotY);\n" +
    "  float s = sin(uRotY);\n" +
    "  vec3 rp = vec3(aPos.x * c - aPos.z * s, aPos.y, aPos.x * s + aPos.z * c);\n" +
    "  vec3 rn = vec3(aNormal.x * c - aNormal.z * s, aNormal.y, aNormal.x * s + aNormal.z * c);\n" +
    "  vec3 worldPos = uStarCenter + rp * uScale;\n" +
    "  vWorldPos = worldPos;\n" +
    "  vNormal = normalize(rn);\n" +
    "  vRadius = length(aPos);\n" +
    "  gl_Position = uViewProj * vec4(worldPos, 1.0);\n" +
    "}\n";

  var STAR_MESH_FS =
    PREC_HEADER +
    "uniform vec3 uCameraPos;\n" +
    "uniform float uTime;\n" +
    "uniform float uIntensity;\n" +
    "\n" +
    "varying vec3 vNormal;\n" +
    "varying vec3 vWorldPos;\n" +
    "varying float vRadius;\n" +
    "\n" +
    "void main() {\n" +
    "  vec3 V = normalize(uCameraPos - vWorldPos);\n" +
    "  vec3 N = normalize(vNormal);\n" +
    "  vec3 L1 = normalize(vec3(0.5, 0.85, 0.6));\n" +
    "  vec3 L2 = normalize(vec3(-0.7, -0.2, 0.7));\n" +
    "\n" +
    "  float diff = abs(dot(N, L1)) * 0.65 + abs(dot(N, L2)) * 0.35;\n" +
    "  float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.2);\n" +
    "\n" +
    "  vec3 coreCol = vec3(1.0, 0.97, 0.90);\n" +
    "  vec3 edgeCol = mix(vec3(0.32, 0.88, 1.0), vec3(0.98, 0.52, 0.86), 0.5 + 0.5 * sin(uTime * 1.8 + vRadius * 6.0));\n" +
    "  vec3 col = mix(coreCol, edgeCol, clamp(vRadius * 1.9 + fresnel * 0.55, 0.0, 1.0));\n" +
    "  col *= (0.72 + diff * 0.65 + fresnel * 0.85) * uIntensity;\n" +
    "  gl_FragColor = vec4(col, 1.0);\n" +
    "}\n";

  // Pass 4: 相机朝向八角星衍射光晕 Billboard 四边形（彻底规避 PointSize 截断）
  var FLARE_VS =
    "precision highp float;\n" +
    "attribute vec2 aCorner;\n" +
    "\n" +
    "uniform mat4 uViewProj;\n" +
    "uniform vec3 uCenter;\n" +
    "uniform vec3 uCamRight;\n" +
    "uniform vec3 uCamUp;\n" +
    "uniform float uSize;\n" +
    "\n" +
    "varying vec2 vUv;\n" +
    "\n" +
    "void main() {\n" +
    "  vUv = aCorner;\n" +
    "  vec3 worldPos = uCenter + (uCamRight * aCorner.x + uCamUp * aCorner.y) * uSize;\n" +
    "  gl_Position = uViewProj * vec4(worldPos, 1.0);\n" +
    "}\n";

  var FLARE_FS =
    PREC_HEADER +
    "varying vec2 vUv;\n" +
    "uniform float uTime;\n" +
    "uniform float uIntensity;\n" +
    "\n" +
    "void main() {\n" +
    "  vec2 p = vUv;\n" +
    "  float r = length(p);\n" +
    "  if (r > 1.0) discard;\n" +
    "\n" +
    "  // 柔和核心光晕\n" +
    "  float glow = exp(-r * 3.8) * 0.92 + exp(-r * 1.9) * 0.30;\n" +
    "\n" +
    "  // 主四道纤细十字星芒\n" +
    "  float breathe = 0.90 + 0.14 * sin(uTime * 2.8);\n" +
    "  float rayH = exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 2.5) * breathe;\n" +
    "  float rayV = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 2.5) * breathe;\n" +
    "\n" +
    "  // 斜向四道精致副星芒\n" +
    "  vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.7071;\n" +
    "  float rayD1 = exp(-abs(d.y) * 32.0) * exp(-abs(d.x) * 4.2) * 0.65;\n" +
    "  float rayD2 = exp(-abs(d.x) * 32.0) * exp(-abs(d.y) * 4.2) * 0.65;\n" +
    "\n" +
    "  float rays = rayH + rayV + rayD1 + rayD2;\n" +
    "  float mask = smoothstep(1.0, 0.2, r);\n" +
    "\n" +
    "  vec3 innerCol = vec3(1.0, 0.98, 0.93);\n" +
    "  vec3 outerCol = mix(vec3(0.32, 0.82, 1.0), vec3(0.95, 0.48, 0.85), 0.5 + 0.5 * sin(uTime * 1.3 + p.x * 2.5));\n" +
    "  vec3 col = (innerCol * (glow * 0.85 + rays * 0.8) + outerCol * (glow * 0.65 + rays * 0.55)) * mask * uIntensity;\n" +
    "  gl_FragColor = vec4(col, clamp((glow + rays) * mask * uIntensity, 0.0, 1.0));\n" +
    "}\n";

  // Pass 5: 动态特效粒子着色器（流星雨 + 环绕心愿星 + 指尖星尘涟漪烟花）
  var FX_VS =
    "precision highp float;\n" +
    "attribute vec3 aPos;\n" +
    "attribute vec4 aColor; // rgb + alpha\n" +
    "attribute float aSize;\n" +
    "\n" +
    "uniform mat4 uViewProj;\n" +
    "uniform mat4 uView;\n" +
    "uniform float uPixelRatio;\n" +
    "\n" +
    "varying vec4 vColor;\n" +
    "\n" +
    "void main() {\n" +
    "  vec4 mvPos = uView * vec4(aPos, 1.0);\n" +
    "  gl_Position = uViewProj * vec4(aPos, 1.0);\n" +
    "  float dist = max(1.5, -mvPos.z);\n" +
    "  gl_PointSize = clamp(aSize * uPixelRatio * (11.5 / dist), 1.8, 38.0);\n" +
    "  vColor = aColor;\n" +
    "}\n";

  var FX_FS =
    PREC_HEADER +
    "varying vec4 vColor;\n" +
    "\n" +
    "void main() {\n" +
    "  vec2 uv = gl_PointCoord - 0.5;\n" +
    "  float r2 = dot(uv, uv) * 4.0;\n" +
    "  if (r2 > 1.0) discard;\n" +
    "  float core = exp(-r2 * 7.2);\n" +
    "  float halo = exp(-r2 * 2.0) * 0.52;\n" +
    "  float energy = (core + halo) * vColor.a;\n" +
    "  vec3 col = vColor.rgb * energy + vec3(1.0, 0.98, 0.96) * core * vColor.a * 0.42;\n" +
    "  gl_FragColor = vec4(col, clamp(energy, 0.0, 1.0));\n" +
    "}\n";

  // Pass 6: Bloom 阈值提亮着色器
  var BRIGHT_FS =
    PREC_HEADER +
    "varying vec2 vUv;\n" +
    "uniform sampler2D uScene;\n" +
    "void main() {\n" +
    "  vec3 col = texture2D(uScene, vUv).rgb;\n" +
    "  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));\n" +
    "  float soft = smoothstep(0.32, 0.95, lum);\n" +
    "  gl_FragColor = vec4(col * soft, 1.0);\n" +
    "}\n";

  // Pass 7: 9-tap 可分离高斯模糊着色器
  var BLUR_FS =
    PREC_HEADER +
    "varying vec2 vUv;\n" +
    "uniform sampler2D uTex;\n" +
    "uniform vec2 uDir;\n" +
    "void main() {\n" +
    "  vec3 sum = texture2D(uTex, vUv).rgb * 0.227027;\n" +
    "  sum += texture2D(uTex, vUv + uDir * 1.384615).rgb * 0.316216;\n" +
    "  sum += texture2D(uTex, vUv - uDir * 1.384615).rgb * 0.316216;\n" +
    "  sum += texture2D(uTex, vUv + uDir * 3.230769).rgb * 0.070270;\n" +
    "  sum += texture2D(uTex, vUv - uDir * 3.230769).rgb * 0.070270;\n" +
    "  gl_FragColor = vec4(sum, 1.0);\n" +
    "}\n";

  // Pass 8: Bloom 最终合成与电影级柔和色调映射
  var COMPOSITE_FS =
    PREC_HEADER +
    "varying vec2 vUv;\n" +
    "uniform sampler2D uScene;\n" +
    "uniform sampler2D uBloom;\n" +
    "uniform float uBloomStrength;\n" +
    "void main() {\n" +
    "  vec3 base = texture2D(uScene, vUv).rgb;\n" +
    "  vec3 bloom = texture2D(uBloom, vUv).rgb;\n" +
    "  vec3 col = base + bloom * uBloomStrength;\n" +
    "  // 平滑软高光压缩，防止重叠极光颗粒过曝发死白\n" +
    "  col = col / (vec3(1.0) + col * 0.36);\n" +
    "  // 轻微电影暗角聚焦圣诞树主体\n" +
    "  vec2 dv = vUv - 0.5;\n" +
    "  float vig = 1.0 - dot(dv, dv) * 0.38;\n" +
    "  gl_FragColor = vec4(col * vig, 1.0);\n" +
    "}\n";

  // ===================== WebGL 工具函数 =====================
  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var err = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error("Shader compile error: " + err);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      var err = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error("Program link error: " + err);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  function createFBO(gl, width, height, withDepth) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    var rbo = null;
    if (withDepth) {
      rbo = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rbo);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbo);
    }

    var complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);

    if (!complete) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      if (rbo) gl.deleteRenderbuffer(rbo);
      return null;
    }
    return { fbo: fbo, tex: tex, rbo: rbo, width: width, height: height };
  }

  function destroyFBO(gl, obj) {
    if (!obj) return;
    if (obj.fbo) gl.deleteFramebuffer(obj.fbo);
    if (obj.tex) gl.deleteTexture(obj.tex);
    if (obj.rbo) gl.deleteRenderbuffer(obj.rbo);
  }

  // ===================== 构建真实 3D 切面立体八角星网格 =====================
  function build3DOctagramGeometry() {
    var vertices = []; // interleaved: x, y, z, nx, ny, nz

    function pushTri(a, b, c) {
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy;
      var ny = uz * vx - ux * vz;
      var nz = ux * vy - uy * vx;
      var len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      vertices.push(
        a[0], a[1], a[2], nx, ny, nz,
        b[0], b[1], b[2], nx, ny, nz,
        c[0], c[1], c[2], nx, ny, nz
      );
    }

    // 在 XY 平面构造 16 顶点交替的 8 芒星轮廓（4主长芒 + 4副斜芒 + 8内凹谷点）
    var ring = [];
    var segments = 16;
    for (var i = 0; i < segments; i++) {
      var angle = (i / segments) * Math.PI * 2 + Math.PI * 0.5;
      var rad;
      if (i % 4 === 0) {
        rad = 0.35; // 上下左右主长芒
      } else if (i % 2 === 0) {
        rad = 0.245; // 斜向45度次长芒
      } else {
        rad = 0.095; // 星体腰部谷点
      }
      ring.push([Math.cos(angle) * rad, Math.sin(angle) * rad, 0]);
    }

    var frontApex = [0, 0, 0.135];
    var backApex = [0, 0, -0.135];

    for (var j = 0; j < segments; j++) {
      var p1 = ring[j];
      var p2 = ring[(j + 1) % segments];
      pushTri(frontApex, p1, p2);
      pushTri(backApex, p2, p1);
    }

    // 额外在 ZY 平面加一组垂直交叉薄星芒，从侧面 90° 观看依然立体璀璨
    var ringZ = [];
    for (var k = 0; k < segments; k++) {
      var angZ = (k / segments) * Math.PI * 2 + Math.PI * 0.5;
      var radZ = k % 4 === 0 ? 0.32 : k % 2 === 0 ? 0.21 : 0.082;
      ringZ.push([0, Math.sin(angZ) * radZ, Math.cos(angZ) * radZ]);
    }
    var rightApex = [0.11, 0, 0];
    var leftApex = [-0.11, 0, 0];
    for (var m = 0; m < segments; m++) {
      var q1 = ringZ[m];
      var q2 = ringZ[(m + 1) % segments];
      pushTri(rightApex, q1, q2);
      pushTri(leftApex, q2, q1);
    }

    return new Float32Array(vertices);
  }

  // ===================== 构建万千极光粒子树数据 =====================
  function buildTreeParticleData(totalCount, palette) {
    var floatsPerVert = 13; // scatter(3) + target(3) + color(3) + meta(4)
    var data = new Float32Array(totalCount * floatsPerVert);
    var ptr = 0;

    var cCyan = palette.iceCyan;
    var cBlue = palette.skyBlue;
    var cViolet = palette.nebulaViolet;
    var cPink = palette.rosePink;
    var cWhite = palette.starWhite;

    function randomScatterPos() {
      // 漫天星河球壳与柔和云团分布
      var u = Math.random();
      var v = Math.random();
      var theta = u * Math.PI * 2;
      var phi = Math.acos(2 * v - 1);
      var r = 2.4 + Math.pow(Math.random(), 0.72) * 5.6;
      return [
        r * Math.sin(phi) * Math.cos(theta),
        (r * Math.cos(phi)) * 0.78 + 0.25,
        r * Math.sin(phi) * Math.sin(theta)
      ];
    }

    function writeParticle(sp, tp, col, size, seed, layerId, hNorm) {
      data[ptr++] = sp[0]; data[ptr++] = sp[1]; data[ptr++] = sp[2];
      data[ptr++] = tp[0]; data[ptr++] = tp[1]; data[ptr++] = tp[2];
      data[ptr++] = col[0]; data[ptr++] = col[1]; data[ptr++] = col[2];
      data[ptr++] = size; data[ptr++] = seed; data[ptr++] = layerId; data[ptr++] = hNorm;
    }

    var treeCount = Math.floor(totalCount * 0.58);
    var ribbonCount = Math.floor(totalCount * 0.22);
    var ringCount = Math.floor(totalCount * 0.13);
    var snowCount = totalCount - treeCount - ribbonCount - ringCount;

    var baseY = -2.25;
    var treeHeight = 4.62; // 到 y = +2.37

    // ---------- Layer 0: 紫粉-冰蓝渐变多层松枝星尘树身 ----------
    for (var i = 0; i < treeCount; i++) {
      var h = Math.pow(Math.random(), 0.80); // 底部略丰满，顶部精致收尖
      var y = baseY + h * treeHeight;
      var theta = Math.random() * Math.PI * 2;

      // 8 层松塔自然轮廓 + 7 瓣松枝径向微起伏
      var tierPhase = (h * 8.0) % 1.0;
      var tierFlair = Math.pow(1.0 - tierPhase, 0.72);
      var coneR = (1.0 - h) * 1.78 + 0.035;
      var branchR = coneR * (0.68 + 0.36 * tierFlair) * (1.0 + 0.12 * Math.cos(theta * 7.0 + h * 4.5));

      var isOuter = Math.random() < 0.74;
      var radialFrac = isOuter
        ? 0.68 + Math.random() * 0.34
        : 0.08 + Math.random() * 0.62;
      var r = branchR * radialFrac;

      // 外缘松枝微微垂坠感
      var droop = 0.105 * radialFrac * (1.0 - h);
      var ty = y - droop + (Math.random() - 0.5) * 0.07;
      var tx = Math.cos(theta) * r;
      var tz = Math.sin(theta) * r;

      // 极光色渐变：底部外缘偏冰青天蓝，中上部过渡星云紫与玫瑰粉
      var gradT = clamp(h * 0.86 + (1.0 - radialFrac) * 0.22 + (Math.random() - 0.5) * 0.14, 0.0, 1.0);
      var col;
      if (gradT < 0.35) {
        col = mixColor(cCyan, cBlue, gradT / 0.35);
      } else if (gradT < 0.70) {
        col = mixColor(cBlue, cViolet, (gradT - 0.35) / 0.35);
      } else {
        col = mixColor(cViolet, cPink, (gradT - 0.70) / 0.30);
      }

      var size = 2.4 + Math.random() * 3.1;
      // 约 11% 点缀璀璨星尘珍珠亮点（营造星河闪烁层次）
      if (Math.random() < 0.11) {
        col = mixColor(col, cWhite, 0.72);
        size = 4.2 + Math.random() * 3.6;
      }

      writeParticle(randomScatterPos(), [tx, ty, tz], col, size, Math.random(), 0.0, h);
    }

    // ---------- Layer 1: 双螺旋盘旋上升极光流光带 ----------
    for (var j = 0; j < ribbonCount; j++) {
      var strand = j % 2;
      var rh = Math.random();
      var turns = 4.35;
      var angle = rh * turns * Math.PI * 2 + strand * Math.PI;
      var ribbonR = (1.0 - rh) * 1.94 + 0.09;

      // 丝带柔和星尘扩散宽度
      var spreadR = (Math.random() - 0.5) * 0.15 * (1.0 - rh * 0.45);
      var spreadY = (Math.random() - 0.5) * 0.11;
      var rx = Math.cos(angle) * (ribbonR + spreadR);
      var rz = Math.sin(angle) * (ribbonR + spreadR);
      var ry = baseY + rh * (treeHeight + 0.12) + spreadY;

      var rCol;
      if (strand === 0) {
        // 第一道丝带：极光冰青 -> 冰蓝 -> 珍珠白
        rCol = mixColor(cCyan, cBlue, rh * 0.75);
        rCol = mixColor(rCol, cWhite, 0.32 + rh * 0.25);
      } else {
        // 第二道丝带：星云紫 -> 梦幻玫粉 -> 暖星白
        rCol = mixColor(cViolet, cPink, rh * 0.85);
        rCol = mixColor(rCol, cWhite, 0.28 + rh * 0.25);
      }

      var rSize = 3.2 + Math.random() * 4.0;
      var seedVal = strand === 0 ? Math.random() * 0.48 : 0.52 + Math.random() * 0.48;
      writeParticle(randomScatterPos(), [rx, ry, rz], rCol, rSize, seedVal, 1.0, rh);
    }

    // ---------- Layer 2: 底部星空同心波纹光环 ----------
    var ringRadii = [0.85, 1.48, 2.18, 2.95];
    for (var k = 0; k < ringCount; k++) {
      var pick = Math.random();
      var rr;
      if (pick < 0.78) {
        var ringIdx = Math.floor(Math.random() * ringRadii.length);
        rr = ringRadii[ringIdx] + (Math.random() - 0.5) * 0.24;
      } else {
        rr = 0.35 + Math.pow(Math.random(), 0.85) * 3.1;
      }
      var rAng = Math.random() * Math.PI * 2;
      var fx = Math.cos(rAng) * rr;
      var fz = Math.sin(rAng) * rr;
      var fy = -2.36 + (Math.random() - 0.5) * 0.05;

      var normR = clamp(rr / 3.3, 0.0, 1.0);
      var fCol = mixColor(cBlue, cViolet, normR);
      if (Math.random() < 0.35) {
        fCol = mixColor(fCol, cCyan, 0.55);
      } else if (Math.random() < 0.25) {
        fCol = mixColor(fCol, cPink, 0.5);
      }
      var fSize = (2.0 + Math.random() * 2.8) * (1.1 - normR * 0.32);
      writeParticle(randomScatterPos(), [fx, fy, fz], fCol, fSize, Math.random(), 2.0, 0.02);
    }

    // ---------- Layer 3: 漫天荧光飘雪 ----------
    for (var s = 0; s < snowCount; s++) {
      var sAng = Math.random() * Math.PI * 2;
      var sRad = 0.6 + Math.sqrt(Math.random()) * 4.4;
      var sx = Math.cos(sAng) * sRad;
      var sz = Math.sin(sAng) * sRad;
      var sy = -2.6 + Math.random() * 7.2;

      var sCol = mixColor(cWhite, Math.random() < 0.5 ? cBlue : cPink, 0.32);
      var sSize = 2.4 + Math.random() * 3.4;
      writeParticle([sx * 1.1, sy, sz * 1.1], [sx, sy, sz], sCol, sSize, Math.random(), 3.0, Math.random());
    }

    return {
      buffer: data,
      count: totalCount
    };
  }

  // ===================== 主引擎类 AuroraEngine =====================
  function AuroraEngine(canvas, options) {
    this.canvas = canvas;
    this.options = options || {};
    this.gl = null;
    this.isSupported = false;

    this.width = 1;
    this.height = 1;
    this.cssWidth = 1;
    this.cssHeight = 1;
    this.dpr = 1;

    // 相机与轨道控制参数
    this.fovRad = (48 * Math.PI) / 180;
    this.targetY = 0.12;
    this.azimuth = 0.0;
    this.polar = 1.44; // 略微平视偏仰的优雅角度
    this.distance = 8.4;
    this.baseDistance = 8.4;
    this.minDistance = 4.6;
    this.maxDistance = 14.5;

    this.velAzimuth = 0;
    this.velPolar = 0;
    this.isDragging = false;
    this.lastInteractTime = -10;
    this.autoRotateSpeed = (global.AURORA_CONFIG && global.AURORA_CONFIG.scene && global.AURORA_CONFIG.scene.autoRotateSpeed) || 0.19;

    // 景深微视差（来自桌面鼠标或手机陀螺仪）
    this.targetParallaxX = 0;
    this.targetParallaxY = 0;
    this.parallaxX = 0;
    this.parallaxY = 0;

    // 矩阵与相机基向量缓存
    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.viewProjMat = new Float32Array(16);
    this.cameraPos = [0, 0.8, 8.4];
    this.camRight = [1, 0, 0];
    this.camUp = [0, 1, 0];
    this.camForward = [0, 0, -1];
    this.topStarWorld = [0, 2.56, 0];

    // 状态与动画时间轴
    this.time = 0;
    this.lastFrameTs = 0;
    this.rafId = null;

    this.converging = false;
    this.convergeStartTime = 0;
    this.convergeDuration = (global.AURORA_CONFIG && global.AURORA_CONFIG.scene && global.AURORA_CONFIG.scene.convergeDuration) || 3.5;
    this.convergeProgress = 0.0;
    this.hasConverged = false;
    this.onConvergeComplete = null;

    // 树顶星芒脉冲彩蛋
    this.pulseProgress = -1.0;
    this.starFlash = 0.0;

    // 动态特效池：流星雨、环绕心愿星、指尖星尘烟花
    this.meteors = [];
    this.nextAmbientMeteorTime = 4.5;
    this.wishStars = [];
    this.fxParticles = [];
    this.maxFxVerts = 2200;
    this.fxVertexData = new Float32Array(this.maxFxVerts * 8); // pos(3) + rgba(4) + size(1)

    // FBO Bloom 管线
    this.useBloom = true;
    this.sceneFBO = null;
    this.bloomFBO_A = null;
    this.bloomFBO_B = null;
    this.bloomStrength = (global.AURORA_CONFIG && global.AURORA_CONFIG.scene && global.AURORA_CONFIG.scene.bloomStrength) || 0.62;

    this._initWebGL();
  }

  AuroraEngine.prototype._initWebGL = function () {
    var attrs = {
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance"
    };

    var gl =
      this.canvas.getContext("webgl", attrs) ||
      this.canvas.getContext("experimental-webgl", attrs);

    if (!gl) {
      this.isSupported = false;
      return;
    }

    this.gl = gl;
    this.isSupported = true;

    // 1. 编译着色器程序
    this.skyProg = createProgram(gl, QUAD_VS, SKY_FS);
    this.treeProg = createProgram(gl, TREE_VS, TREE_FS);
    this.starMeshProg = createProgram(gl, STAR_MESH_VS, STAR_MESH_FS);
    this.flareProg = createProgram(gl, FLARE_VS, FLARE_FS);
    this.fxProg = createProgram(gl, FX_VS, FX_FS);
    this.brightProg = createProgram(gl, QUAD_VS, BRIGHT_FS);
    this.blurProg = createProgram(gl, QUAD_VS, BLUR_FS);
    this.compositeProg = createProgram(gl, QUAD_VS, COMPOSITE_FS);

    this._cacheLocations();

    // 2. 全屏四边形缓冲
    this.quadVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    // 3. 粒子树缓冲（按视口尺寸自适应粒子数）
    var cfg = (global.AURORA_CONFIG && global.AURORA_CONFIG.scene) || {};
    var isMobile = window.innerWidth < 768;
    var count = isMobile ? (cfg.mobileParticleCount || 10200) : (cfg.desktopParticleCount || 15000);
    var palette = cfg.palette || {
      iceCyan: [0.18, 0.84, 0.78],
      skyBlue: [0.22, 0.74, 0.98],
      nebulaViolet: [0.66, 0.34, 0.97],
      rosePink: [0.96, 0.45, 0.72],
      starWhite: [1.0, 0.96, 0.92]
    };

    var treeGeo = buildTreeParticleData(count, palette);
    this.treeCount = treeGeo.count;
    this.treeVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.treeVBO);
    gl.bufferData(gl.ARRAY_BUFFER, treeGeo.buffer, gl.STATIC_DRAW);

    // 4. 树顶 3D 切面立体八角星网格缓冲
    var starMeshData = build3DOctagramGeometry();
    this.starMeshVertCount = starMeshData.length / 6;
    this.starMeshVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.starMeshVBO);
    gl.bufferData(gl.ARRAY_BUFFER, starMeshData, gl.STATIC_DRAW);

    // 5. 动态 FX 粒子缓冲
    this.fxVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVBO);
    gl.bufferData(gl.ARRAY_BUFFER, this.fxVertexData.byteLength, gl.DYNAMIC_DRAW);

    this.resize();
    this._bindContextLoss();
  };

  AuroraEngine.prototype._cacheLocations = function () {
    var gl = this.gl;
    this.loc = {
      sky: {
        aPos: gl.getAttribLocation(this.skyProg, "aPos"),
        uTime: gl.getUniformLocation(this.skyProg, "uTime"),
        uResolution: gl.getUniformLocation(this.skyProg, "uResolution"),
        uParallax: gl.getUniformLocation(this.skyProg, "uParallax"),
        uConverge: gl.getUniformLocation(this.skyProg, "uConverge"),
        uFlash: gl.getUniformLocation(this.skyProg, "uFlash")
      },
      tree: {
        aScatterPos: gl.getAttribLocation(this.treeProg, "aScatterPos"),
        aTargetPos: gl.getAttribLocation(this.treeProg, "aTargetPos"),
        aColor: gl.getAttribLocation(this.treeProg, "aColor"),
        aMeta: gl.getAttribLocation(this.treeProg, "aMeta"),
        uViewProj: gl.getUniformLocation(this.treeProg, "uViewProj"),
        uView: gl.getUniformLocation(this.treeProg, "uView"),
        uTime: gl.getUniformLocation(this.treeProg, "uTime"),
        uConverge: gl.getUniformLocation(this.treeProg, "uConverge"),
        uPixelRatio: gl.getUniformLocation(this.treeProg, "uPixelRatio"),
        uPulseProgress: gl.getUniformLocation(this.treeProg, "uPulseProgress")
      },
      starMesh: {
        aPos: gl.getAttribLocation(this.starMeshProg, "aPos"),
        aNormal: gl.getAttribLocation(this.starMeshProg, "aNormal"),
        uViewProj: gl.getUniformLocation(this.starMeshProg, "uViewProj"),
        uStarCenter: gl.getUniformLocation(this.starMeshProg, "uStarCenter"),
        uScale: gl.getUniformLocation(this.starMeshProg, "uScale"),
        uRotY: gl.getUniformLocation(this.starMeshProg, "uRotY"),
        uCameraPos: gl.getUniformLocation(this.starMeshProg, "uCameraPos"),
        uTime: gl.getUniformLocation(this.starMeshProg, "uTime"),
        uIntensity: gl.getUniformLocation(this.starMeshProg, "uIntensity")
      },
      flare: {
        aCorner: gl.getAttribLocation(this.flareProg, "aCorner"),
        uViewProj: gl.getUniformLocation(this.flareProg, "uViewProj"),
        uCenter: gl.getUniformLocation(this.flareProg, "uCenter"),
        uCamRight: gl.getUniformLocation(this.flareProg, "uCamRight"),
        uCamUp: gl.getUniformLocation(this.flareProg, "uCamUp"),
        uSize: gl.getUniformLocation(this.flareProg, "uSize"),
        uTime: gl.getUniformLocation(this.flareProg, "uTime"),
        uIntensity: gl.getUniformLocation(this.flareProg, "uIntensity")
      },
      fx: {
        aPos: gl.getAttribLocation(this.fxProg, "aPos"),
        aColor: gl.getAttribLocation(this.fxProg, "aColor"),
        aSize: gl.getAttribLocation(this.fxProg, "aSize"),
        uViewProj: gl.getUniformLocation(this.fxProg, "uViewProj"),
        uView: gl.getUniformLocation(this.fxProg, "uView"),
        uPixelRatio: gl.getUniformLocation(this.fxProg, "uPixelRatio")
      },
      bright: {
        aPos: gl.getAttribLocation(this.brightProg, "aPos"),
        uScene: gl.getUniformLocation(this.brightProg, "uScene")
      },
      blur: {
        aPos: gl.getAttribLocation(this.blurProg, "aPos"),
        uTex: gl.getUniformLocation(this.blurProg, "uTex"),
        uDir: gl.getUniformLocation(this.blurProg, "uDir")
      },
      comp: {
        aPos: gl.getAttribLocation(this.compositeProg, "aPos"),
        uScene: gl.getUniformLocation(this.compositeProg, "uScene"),
        uBloom: gl.getUniformLocation(this.compositeProg, "uBloom"),
        uBloomStrength: gl.getUniformLocation(this.compositeProg, "uBloomStrength")
      }
    };
  };

  AuroraEngine.prototype._bindContextLoss = function () {
    var self = this;
    this.canvas.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      if (self.rafId) {
        cancelAnimationFrame(self.rafId);
        self.rafId = null;
      }
    });
    this.canvas.addEventListener("webglcontextrestored", function () {
      self._initWebGL();
      self.start();
    });
  };

  AuroraEngine.prototype._rebuildFBOs = function () {
    var gl = this.gl;
    if (!gl) return;
    destroyFBO(gl, this.sceneFBO);
    destroyFBO(gl, this.bloomFBO_A);
    destroyFBO(gl, this.bloomFBO_B);

    var w = Math.max(64, this.width);
    var h = Math.max(64, this.height);
    var bw = Math.max(64, Math.floor(w * 0.5));
    var bh = Math.max(64, Math.floor(h * 0.5));

    this.sceneFBO = createFBO(gl, w, h, true);
    this.bloomFBO_A = createFBO(gl, bw, bh, false);
    this.bloomFBO_B = createFBO(gl, bw, bh, false);

    this.useBloom = !!(this.sceneFBO && this.bloomFBO_A && this.bloomFBO_B);
  };

  AuroraEngine.prototype.resize = function () {
    if (!this.gl) return;
    this.cssWidth = Math.max(1, window.innerWidth);
    this.cssHeight = Math.max(1, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    this.width = Math.floor(this.cssWidth * this.dpr);
    this.height = Math.floor(this.cssHeight * this.dpr);

    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.style.width = this.cssWidth + "px";
    this.canvas.style.height = this.cssHeight + "px";

    // 竖屏自适应距离：确保窄屏手机也能完整优雅展示整棵极光树+星芒+底部光环
    var aspect = this.cssWidth / this.cssHeight;
    var portraitScale = aspect < 1.0 ? clamp(Math.pow(0.80 / aspect, 0.42), 1.0, 1.48) : 1.0;
    var prevBase = this.baseDistance;
    this.baseDistance = 8.05 * portraitScale;
    this.minDistance = 4.6 * portraitScale;
    this.maxDistance = 13.8 * portraitScale;

    // 若用户未手动大幅缩放，跟随窗口变化保持居中构图
    if (Math.abs(this.distance - prevBase) < 0.8 || this.time < 0.5) {
      this.distance = this.baseDistance;
    } else {
      this.distance = clamp(this.distance, this.minDistance, this.maxDistance);
    }

    // 竖屏微调垂直构图中心，为底部操作胶囊栏留出舒展呼吸空间
    this.targetY = aspect < 0.85 ? 0.02 : 0.14;

    this._rebuildFBOs();
  };

  AuroraEngine.prototype.start = function () {
    if (!this.isSupported || this.rafId) return;
    var self = this;
    this.lastFrameTs = performance.now();

    function loop(now) {
      self.rafId = requestAnimationFrame(loop);
      var dt = Math.min(0.05, Math.max(0.001, (now - self.lastFrameTs) * 0.001));
      self.lastFrameTs = now;
      self._update(dt);
      self._render();
    }
    this.rafId = requestAnimationFrame(loop);
  };

  AuroraEngine.prototype.startConvergence = function (onComplete) {
    if (this.converging || this.hasConverged) {
      if (this.hasConverged && typeof onComplete === "function") onComplete();
      return;
    }
    this.converging = true;
    this.convergeStartTime = this.time;
    this.onConvergeComplete = onComplete || null;
  };

  AuroraEngine.prototype.skipToActive = function () {
    this.converging = false;
    this.convergeProgress = 1.0;
    this.hasConverged = true;
  };

  // ===================== 轨道旋转、捏合缩放与视差控制 =====================
  AuroraEngine.prototype.setDragging = function (dragging) {
    this.isDragging = dragging;
    if (!dragging) {
      this.lastInteractTime = this.time;
    }
  };

  AuroraEngine.prototype.rotateBy = function (dxCss, dyCss) {
    var scale = 0.0068;
    var dAz = -dxCss * scale;
    var dPo = -dyCss * scale * 0.72;
    this.azimuth += dAz;
    this.polar = clamp(this.polar + dPo, 0.72, 1.80);
    this.velAzimuth = dAz * 0.85;
    this.velPolar = dPo * 0.75;
    this.lastInteractTime = this.time;
  };

  AuroraEngine.prototype.zoomBy = function (delta) {
    this.distance = clamp(this.distance + delta, this.minDistance, this.maxDistance);
    this.lastInteractTime = this.time;
  };

  AuroraEngine.prototype.setParallaxTarget = function (nx, ny) {
    this.targetParallaxX = clamp(nx, -1, 1);
    this.targetParallaxY = clamp(ny, -1, 1);
  };

  // ===================== 3D→2D 投影与射线工具 =====================
  AuroraEngine.prototype._projectWorldToScreen = function (pos) {
    var m = this.viewProjMat;
    var x = pos[0], y = pos[1], z = pos[2];
    var cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    var cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    var cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    var cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.01) return { x: -9999, y: -9999, visible: false };
    var ndcX = cx / cw;
    var ndcY = cy / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * this.cssWidth,
      y: (0.5 - ndcY * 0.5) * this.cssHeight,
      depth: cz / cw,
      visible: ndcX >= -1.2 && ndcX <= 1.2 && ndcY >= -1.2 && ndcY <= 1.2
    };
  };

  AuroraEngine.prototype._screenToWorld = function (cssX, cssY, planeDepth) {
    var ndcX = (cssX / Math.max(1, this.cssWidth)) * 2 - 1;
    var ndcY = 1 - (cssY / Math.max(1, this.cssHeight)) * 2;
    var aspect = this.cssWidth / Math.max(1, this.cssHeight);
    var tanHalfFov = Math.tan(this.fovRad * 0.5);
    var d = planeDepth || this.distance * 0.72;
    var wx = ndcX * aspect * tanHalfFov * d;
    var wy = ndcY * tanHalfFov * d;
    return [
      this.cameraPos[0] + this.camForward[0] * d + this.camRight[0] * wx + this.camUp[0] * wy,
      this.cameraPos[1] + this.camForward[1] * d + this.camRight[1] * wx + this.camUp[1] * wy,
      this.cameraPos[2] + this.camForward[2] * d + this.camRight[2] * wx + this.camUp[2] * wy
    ];
  };

  AuroraEngine.prototype.getTopStarScreenPos = function () {
    return this._projectWorldToScreen(this.topStarWorld);
  };

  // ===================== 互动彩蛋：流星雨、心愿星、指尖烟花 =====================
  AuroraEngine.prototype._spawnOneMeteor = function (delaySec) {
    var startX = (Math.random() - 0.15) * 11.5;
    var startY = 3.2 + Math.random() * 3.8;
    var startZ = -4.5 - Math.random() * 5.0;
    var speed = 7.2 + Math.random() * 4.5;
    var dirX = -0.82 - Math.random() * 0.35;
    var dirY = -0.45 - Math.random() * 0.25;
    var dirZ = (Math.random() - 0.5) * 0.25;
    var dLen = Math.hypot(dirX, dirY, dirZ) || 1;
    dirX /= dLen; dirY /= dLen; dirZ /= dLen;

    var palettePick = Math.random();
    var color =
      palettePick < 0.4
        ? [0.35, 0.92, 1.0]
        : palettePick < 0.75
          ? [0.98, 0.58, 0.92]
          : [0.85, 0.95, 1.0];

    this.meteors.push({
      x: startX, y: startY, z: startZ,
      vx: dirX * speed, vy: dirY * speed, vz: dirZ * speed,
      age: -(delaySec || 0),
      life: 1.05 + Math.random() * 0.55,
      color: color,
      size: 6.5 + Math.random() * 3.5
    });
  };

  AuroraEngine.prototype.triggerStarEasterEgg = function () {
    this.pulseProgress = 0.0;
    this.starFlash = 1.0;

    // 召唤 16 颗璀璨极光流星雨
    for (var i = 0; i < 16; i++) {
      this._spawnOneMeteor(i * 0.13 + Math.random() * 0.18);
    }

    // 同时在树顶绽放一圈 32 颗星芒火花
    this._spawn3DBurst(this.topStarWorld[0], this.topStarWorld[1], this.topStarWorld[2], 32, 1.45);
  };

  AuroraEngine.prototype._spawn3DBurst = function (wx, wy, wz, count, speedScale) {
    var sp = speedScale || 1.0;
    var colors = [
      [0.26, 0.90, 0.92],
      [0.42, 0.74, 1.0],
      [0.78, 0.46, 1.0],
      [0.98, 0.54, 0.80],
      [1.0, 0.95, 0.84]
    ];
    for (var i = 0; i < count; i++) {
      var u = Math.random();
      var v = Math.random();
      var theta = u * Math.PI * 2;
      var phi = Math.acos(2 * v - 1);
      var spd = (0.45 + Math.random() * 1.45) * sp;
      var col = colors[i % colors.length];
      this.fxParticles.push({
        x: wx, y: wy, z: wz,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd,
        vz: Math.sin(phi) * Math.sin(theta) * spd,
        age: 0,
        life: 0.75 + Math.random() * 0.65,
        color: col,
        size: 4.0 + Math.random() * 4.5,
        gravity: -0.25
      });
    }
    this._trimFxParticles();
  };

  AuroraEngine.prototype.spawnTapFirework = function (cssX, cssY) {
    var world = this._screenToWorld(cssX, cssY, this.distance * 0.72);
    // 1. 极光星尘小烟花（26 颗随机辐射星火）
    this._spawn3DBurst(world[0], world[1], world[2], 26, 0.95);

    // 2. 面向相机的极光涟漪光环（18 颗均匀环形扩散粒子）
    var ringN = 18;
    for (var i = 0; i < ringN; i++) {
      var ang = (i / ringN) * Math.PI * 2;
      var ca = Math.cos(ang);
      var sa = Math.sin(ang);
      var spd = 1.15;
      var vx = (this.camRight[0] * ca + this.camUp[0] * sa) * spd;
      var vy = (this.camRight[1] * ca + this.camUp[1] * sa) * spd;
      var vz = (this.camRight[2] * ca + this.camUp[2] * sa) * spd;
      var col = i % 2 === 0 ? [0.35, 0.88, 1.0] : [0.96, 0.56, 0.88];
      this.fxParticles.push({
        x: world[0], y: world[1], z: world[2],
        vx: vx, vy: vy, vz: vz,
        age: 0,
        life: 0.62,
        color: col,
        size: 5.2,
        gravity: 0
      });
    }
    this._trimFxParticles();
  };

  AuroraEngine.prototype.spawnPointerTrail = function (cssX, cssY) {
    var world = this._screenToWorld(cssX, cssY, this.distance * 0.68);
    var trailCols = [
      [0.32, 0.88, 1.0],
      [0.72, 0.48, 1.0],
      [0.98, 0.56, 0.84]
    ];
    for (var i = 0; i < 2; i++) {
      var col = trailCols[Math.floor(Math.random() * trailCols.length)];
      this.fxParticles.push({
        x: world[0] + (Math.random() - 0.5) * 0.08,
        y: world[1] + (Math.random() - 0.5) * 0.08,
        z: world[2] + (Math.random() - 0.5) * 0.08,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 0.12 + Math.random() * 0.3,
        vz: (Math.random() - 0.5) * 0.35,
        age: 0,
        life: 0.52 + Math.random() * 0.36,
        color: col,
        size: 3.4 + Math.random() * 3.0,
        gravity: -0.15
      });
    }
    this._trimFxParticles();
  };

  AuroraEngine.prototype._trimFxParticles = function () {
    if (this.fxParticles.length > 680) {
      this.fxParticles.splice(0, this.fxParticles.length - 680);
    }
  };

  AuroraEngine.prototype.addWishStar = function (wishObj, animateLaunch) {
    var idx = this.wishStars.length;
    var hNorm = 0.22 + ((idx * 0.37) % 0.62);
    var orbitY = -1.65 + hNorm * 3.25;
    var orbitRadius = (1.0 - hNorm) * 1.55 + 0.92;
    var orbitSpeed = (idx % 2 === 0 ? 1 : -1) * (0.42 + (idx % 4) * 0.08);
    var phase = idx * 2.15 + Math.random() * 0.6;
    var tilt = (idx % 2 === 0 ? 0.22 : -0.18) + (Math.random() - 0.5) * 0.12;

    var starColors = [
      [1.0, 0.90, 0.58],  // 暖金星愿
      [0.45, 0.95, 1.0],  // 极光青星愿
      [1.0, 0.62, 0.88],  // 玫瑰粉星愿
      [0.82, 0.68, 1.0]   // 星云紫星愿
    ];

    var star = {
      id: wishObj.id || ("w_" + Date.now() + "_" + idx),
      text: wishObj.text,
      orbitY: orbitY,
      orbitRadius: orbitRadius,
      orbitSpeed: orbitSpeed,
      phase: phase,
      tilt: tilt,
      color: starColors[idx % starColors.length],
      launching: !!animateLaunch,
      launchElapsed: 0,
      launchDuration: 2.0,
      pos: [0, orbitY, orbitRadius],
      trail: []
    };

    // 非动画恢复（从 localStorage 载入）时立即定位在轨道上
    if (!star.launching) {
      this._computeWishOrbitPos(star, this.time, star.pos);
    }

    this.wishStars.push(star);
    if (this.wishStars.length > 24) {
      this.wishStars.shift();
    }
    return star;
  };

  AuroraEngine.prototype._computeWishOrbitPos = function (star, t, out) {
    var ang = star.phase + t * star.orbitSpeed;
    var x = Math.cos(ang) * star.orbitRadius;
    var z = Math.sin(ang) * star.orbitRadius;
    var y = star.orbitY + Math.sin(ang * 2.0) * star.tilt;
    out[0] = x; out[1] = y; out[2] = z;
    return out;
  };

  AuroraEngine.prototype.getWishStarScreenPos = function (wishStar) {
    if (!wishStar) return { x: -9999, y: -9999, visible: false };
    return this._projectWorldToScreen(wishStar.pos);
  };

  AuroraEngine.prototype.hitTestWishStar = function (cssX, cssY) {
    var best = null;
    var bestDist = 40; // 40px 触控友好热区
    for (var i = 0; i < this.wishStars.length; i++) {
      var st = this.wishStars[i];
      if (st.launching) continue;
      var sc = this._projectWorldToScreen(st.pos);
      if (!sc.visible) continue;
      var d = Math.hypot(sc.x - cssX, sc.y - cssY);
      if (d < bestDist) {
        bestDist = d;
        best = { star: st, screen: sc };
      }
    }
    return best;
  };

  // ===================== 每帧状态更新 =====================
  AuroraEngine.prototype._update = function (dt) {
    this.time += dt;

    // 1. 汇聚动画进度更新
    if (this.converging && !this.hasConverged) {
      var elapsed = this.time - this.convergeStartTime;
      this.convergeProgress = clamp(elapsed / this.convergeDuration, 0, 1);
      if (this.convergeProgress >= 1.0) {
        this.converging = false;
        this.hasConverged = true;
        this.starFlash = 0.85;
        this._spawn3DBurst(this.topStarWorld[0], this.topStarWorld[1], this.topStarWorld[2], 24, 1.1);
        if (typeof this.onConvergeComplete === "function") {
          var cb = this.onConvergeComplete;
          this.onConvergeComplete = null;
          cb();
        }
      }
    }

    // 2. 相机惯性阻尼 + 松手后平滑恢复优雅自转
    if (!this.isDragging) {
      this.azimuth += this.velAzimuth;
      this.polar = clamp(this.polar + this.velPolar, 0.72, 1.80);
      this.velAzimuth *= Math.pow(0.91, dt * 60);
      this.velPolar *= Math.pow(0.90, dt * 60);

      var idleSec = this.time - this.lastInteractTime;
      var resumeFactor = this.hasConverged ? clamp((idleSec - 1.8) / 1.4, 0, 1) : 0.65;
      this.azimuth += this.autoRotateSpeed * resumeFactor * dt;
    }

    // 3. 景深微视差阻尼平滑
    var pLerp = 1.0 - Math.exp(-dt * 5.2);
    this.parallaxX += (this.targetParallaxX - this.parallaxX) * pLerp;
    this.parallaxY += (this.targetParallaxY - this.parallaxY) * pLerp;

    // 4. 计算实时相机矩阵与基向量
    var effAz = this.azimuth + this.parallaxX * 0.14;
    var effPol = clamp(this.polar - this.parallaxY * 0.08, 0.68, 1.82);

    var sinP = Math.sin(effPol);
    var cosP = Math.cos(effPol);
    var sinA = Math.sin(effAz);
    var cosA = Math.cos(effAz);

    var target = [this.parallaxX * 0.12, this.targetY + this.parallaxY * 0.08, 0];
    this.cameraPos[0] = target[0] + this.distance * sinP * sinA;
    this.cameraPos[1] = target[1] + this.distance * cosP;
    this.cameraPos[2] = target[2] + this.distance * sinP * cosA;

    var aspect = this.cssWidth / Math.max(1, this.cssHeight);
    mat4Perspective(this.projMat, this.fovRad, aspect, 0.15, 65.0);
    mat4LookAt(this.viewMat, this.cameraPos, target, [0, 1, 0]);
    mat4Multiply(this.viewProjMat, this.projMat, this.viewMat);

    // 从列主序 View 矩阵提取世界空间 Right / Up / Forward 基向量
    this.camRight[0] = this.viewMat[0]; this.camRight[1] = this.viewMat[4]; this.camRight[2] = this.viewMat[8];
    this.camUp[0] = this.viewMat[1]; this.camUp[1] = this.viewMat[5]; this.camUp[2] = this.viewMat[9];
    this.camForward[0] = -this.viewMat[2]; this.camForward[1] = -this.viewMat[6]; this.camForward[2] = -this.viewMat[10];

    // 5. 树顶脉冲彩蛋衰减
    if (this.pulseProgress >= 0.0) {
      this.pulseProgress += dt * 0.62;
      if (this.pulseProgress > 1.4) {
        this.pulseProgress = -1.0;
      }
    }
    this.starFlash *= Math.exp(-dt * 2.2);

    // 6. 自然背景偶发单流星
    if (this.hasConverged && this.time >= this.nextAmbientMeteorTime) {
      this._spawnOneMeteor(0);
      this.nextAmbientMeteorTime = this.time + 7.5 + Math.random() * 5.0;
    }

    // 更新流星池
    for (var mi = this.meteors.length - 1; mi >= 0; mi--) {
      var m = this.meteors[mi];
      m.age += dt;
      if (m.age > 0) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
      }
      if (m.age >= m.life) {
        this.meteors.splice(mi, 1);
      }
    }

    // 7. 更新环绕心愿星与放飞上升轨
    for (var wi = 0; wi < this.wishStars.length; wi++) {
      var ws = this.wishStars[wi];
      if (ws.launching) {
        ws.launchElapsed += dt;
        var lt = clamp(ws.launchElapsed / ws.launchDuration, 0, 1);
        var ease = 1.0 - Math.pow(1.0 - lt, 3.0);
        var orbitTarget = [0, 0, 0];
        this._computeWishOrbitPos(ws, this.time, orbitTarget);

        // 从底部前方螺旋升腾飞入轨道
        var spinAng = (1.0 - ease) * Math.PI * 3.0;
        var startX = Math.sin(spinAng) * 0.9 * (1.0 - ease);
        var startY = -2.55;
        var startZ = 2.6 * (1.0 - ease);
        ws.pos[0] = lerp(startX, orbitTarget[0], ease);
        ws.pos[1] = lerp(startY, orbitTarget[1], ease) + Math.sin(lt * Math.PI) * 0.45;
        ws.pos[2] = lerp(startZ, orbitTarget[2], ease);

        if (lt >= 1.0) {
          ws.launching = false;
          this._spawn3DBurst(ws.pos[0], ws.pos[1], ws.pos[2], 18, 0.72);
        }
      } else {
        this._computeWishOrbitPos(ws, this.time, ws.pos);
      }

      // 记录彗尾历史点
      ws.trail.unshift([ws.pos[0], ws.pos[1], ws.pos[2]]);
      if (ws.trail.length > 14) {
        ws.trail.pop();
      }
    }

    // 8. 更新指尖星尘与烟花粒子池
    var drag = Math.pow(0.95, dt * 60);
    for (var fi = this.fxParticles.length - 1; fi >= 0; fi--) {
      var fp = this.fxParticles[fi];
      fp.age += dt;
      if (fp.age >= fp.life) {
        this.fxParticles.splice(fi, 1);
        continue;
      }
      fp.vx *= drag;
      fp.vy = fp.vy * drag + fp.gravity * dt;
      fp.vz *= drag;
      fp.x += fp.vx * dt;
      fp.y += fp.vy * dt;
      fp.z += fp.vz * dt;
    }
  };

  // ===================== 构建动态 FX 顶点数组 =====================
  AuroraEngine.prototype._uploadFxVertices = function () {
    var arr = this.fxVertexData;
    var count = 0;
    var maxV = this.maxFxVerts;

    function pushVert(x, y, z, r, g, b, a, size) {
      if (count >= maxV) return;
      var o = count * 8;
      arr[o] = x; arr[o + 1] = y; arr[o + 2] = z;
      arr[o + 3] = r; arr[o + 4] = g; arr[o + 5] = b; arr[o + 6] = a;
      arr[o + 7] = size;
      count++;
    }

    // 1. 极光流星与拖尾
    for (var i = 0; i < this.meteors.length; i++) {
      var m = this.meteors[i];
      if (m.age < 0) continue;
      var lifeAlpha = Math.sin(clamp(m.age / m.life, 0, 1) * Math.PI);
      var segs = 14;
      for (var s = 0; s < segs; s++) {
        var frac = s / segs;
        var lag = frac * 0.24;
        var px = m.x - m.vx * lag;
        var py = m.y - m.vy * lag;
        var pz = m.z - m.vz * lag;
        var tailA = Math.pow(1.0 - frac, 1.8) * lifeAlpha;
        var sz = m.size * (1.0 - frac * 0.72);
        var cr = lerp(1.0, m.color[0], frac * 0.85);
        var cg = lerp(0.98, m.color[1], frac * 0.85);
        var cb = lerp(1.0, m.color[2], frac * 0.85);
        pushVert(px, py, pz, cr, cg, cb, tailA, sz);
      }
    }

    // 2. 环绕心愿星与拖尾（汇聚过半后显现）
    if (this.convergeProgress > 0.45) {
      var wishVis = clamp((this.convergeProgress - 0.45) / 0.55, 0, 1);
      for (var w = 0; w < this.wishStars.length; w++) {
        var ws = this.wishStars[w];
        var pulse = 0.88 + 0.22 * Math.sin(this.time * 4.2 + w * 1.9);
        // 璀璨心愿主核 + 柔和外光环
        pushVert(ws.pos[0], ws.pos[1], ws.pos[2], 1.0, 0.98, 0.92, wishVis, 15.5 * pulse);
        pushVert(ws.pos[0], ws.pos[1], ws.pos[2], ws.color[0], ws.color[1], ws.color[2], wishVis * 0.75, 24.0 * pulse);

        // 彗尾
        for (var t = 1; t < ws.trail.length; t++) {
          var tp = ws.trail[t];
          var tf = 1.0 - t / ws.trail.length;
          pushVert(tp[0], tp[1], tp[2], ws.color[0], ws.color[1], ws.color[2], tf * tf * 0.65 * wishVis, 3.2 + tf * 6.0);
        }
      }
    }

    // 3. 指尖星尘与点击小烟花
    for (var k = 0; k < this.fxParticles.length; k++) {
      var fp = this.fxParticles[k];
      var rem = 1.0 - fp.age / fp.life;
      var fa = rem * rem;
      pushVert(fp.x, fp.y, fp.z, fp.color[0], fp.color[1], fp.color[2], fa, fp.size * (0.4 + 0.7 * rem));
    }

    if (count > 0) {
      var gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr.subarray(0, count * 8));
    }
    return count;
  };

  // ===================== 主渲染管线 =====================
  AuroraEngine.prototype._renderScenePass = function () {
    var gl = this.gl;

    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.015, 0.02, 0.07, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ----- Pass A: 极光星云夜空 -----
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.skyProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.enableVertexAttribArray(this.loc.sky.aPos);
    gl.vertexAttribPointer(this.loc.sky.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(this.loc.sky.uTime, this.time);
    gl.uniform2f(this.loc.sky.uResolution, this.width, this.height);
    gl.uniform2f(this.loc.sky.uParallax, this.parallaxX, this.parallaxY);
    gl.uniform1f(this.loc.sky.uConverge, this.convergeProgress);
    gl.uniform1f(this.loc.sky.uFlash, this.starFlash);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.loc.sky.aPos);

    // ----- Pass B: 3D 极光圣诞树粒子系统 -----
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);

    gl.useProgram(this.treeProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.treeVBO);
    var stride = 13 * 4;
    gl.enableVertexAttribArray(this.loc.tree.aScatterPos);
    gl.vertexAttribPointer(this.loc.tree.aScatterPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(this.loc.tree.aTargetPos);
    gl.vertexAttribPointer(this.loc.tree.aTargetPos, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(this.loc.tree.aColor);
    gl.vertexAttribPointer(this.loc.tree.aColor, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(this.loc.tree.aMeta);
    gl.vertexAttribPointer(this.loc.tree.aMeta, 4, gl.FLOAT, false, stride, 36);

    gl.uniformMatrix4fv(this.loc.tree.uViewProj, false, this.viewProjMat);
    gl.uniformMatrix4fv(this.loc.tree.uView, false, this.viewMat);
    gl.uniform1f(this.loc.tree.uTime, this.time);
    gl.uniform1f(this.loc.tree.uConverge, this.convergeProgress);
    gl.uniform1f(this.loc.tree.uPixelRatio, this.dpr);
    gl.uniform1f(this.loc.tree.uPulseProgress, this.pulseProgress);
    gl.drawArrays(gl.POINTS, 0, this.treeCount);

    gl.disableVertexAttribArray(this.loc.tree.aScatterPos);
    gl.disableVertexAttribArray(this.loc.tree.aTargetPos);
    gl.disableVertexAttribArray(this.loc.tree.aColor);
    gl.disableVertexAttribArray(this.loc.tree.aMeta);

    // ----- Pass C & D: 树顶立体八角星网格 + 衍射十字光晕 -----
    var starAppear = clamp((this.convergeProgress - 0.74) / 0.26, 0, 1);
    if (starAppear > 0.005) {
      var starEase = 1.0 - Math.pow(1.0 - starAppear, 3.0);
      var starScale = starEase * (0.95 + 0.06 * Math.sin(this.time * 2.5) + this.starFlash * 0.25);
      var starIntensity = starEase * (1.05 + this.starFlash * 0.85);

      // 立体切面八角星 3D 网格
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(this.starMeshProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.starMeshVBO);
      gl.enableVertexAttribArray(this.loc.starMesh.aPos);
      gl.vertexAttribPointer(this.loc.starMesh.aPos, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(this.loc.starMesh.aNormal);
      gl.vertexAttribPointer(this.loc.starMesh.aNormal, 3, gl.FLOAT, false, 24, 12);

      gl.uniformMatrix4fv(this.loc.starMesh.uViewProj, false, this.viewProjMat);
      gl.uniform3f(this.loc.starMesh.uStarCenter, this.topStarWorld[0], this.topStarWorld[1], this.topStarWorld[2]);
      gl.uniform1f(this.loc.starMesh.uScale, starScale);
      gl.uniform1f(this.loc.starMesh.uRotY, this.time * 0.75);
      gl.uniform3f(this.loc.starMesh.uCameraPos, this.cameraPos[0], this.cameraPos[1], this.cameraPos[2]);
      gl.uniform1f(this.loc.starMesh.uTime, this.time);
      gl.uniform1f(this.loc.starMesh.uIntensity, starIntensity);
      gl.drawArrays(gl.TRIANGLES, 0, this.starMeshVertCount);

      gl.disableVertexAttribArray(this.loc.starMesh.aPos);
      gl.disableVertexAttribArray(this.loc.starMesh.aNormal);

      // 相机朝向八角星衍射光晕 Billboard
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.flareProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
      gl.enableVertexAttribArray(this.loc.flare.aCorner);
      gl.vertexAttribPointer(this.loc.flare.aCorner, 2, gl.FLOAT, false, 0, 0);

      gl.uniformMatrix4fv(this.loc.flare.uViewProj, false, this.viewProjMat);
      gl.uniform3f(this.loc.flare.uCenter, this.topStarWorld[0], this.topStarWorld[1], this.topStarWorld[2]);
      gl.uniform3f(this.loc.flare.uCamRight, this.camRight[0], this.camRight[1], this.camRight[2]);
      gl.uniform3f(this.loc.flare.uCamUp, this.camUp[0], this.camUp[1], this.camUp[2]);
      gl.uniform1f(this.loc.flare.uSize, (0.95 + this.starFlash * 0.65) * starEase);
      gl.uniform1f(this.loc.flare.uTime, this.time);
      gl.uniform1f(this.loc.flare.uIntensity, starEase * (0.92 + this.starFlash * 0.95));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(this.loc.flare.aCorner);
    }

    // ----- Pass E: 动态互动粒子层（流星雨 + 心愿星 + 指尖星尘烟花） -----
    var fxCount = this._uploadFxVertices();
    if (fxCount > 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      gl.useProgram(this.fxProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVBO);
      var fStride = 8 * 4;
      gl.enableVertexAttribArray(this.loc.fx.aPos);
      gl.vertexAttribPointer(this.loc.fx.aPos, 3, gl.FLOAT, false, fStride, 0);
      gl.enableVertexAttribArray(this.loc.fx.aColor);
      gl.vertexAttribPointer(this.loc.fx.aColor, 4, gl.FLOAT, false, fStride, 12);
      gl.enableVertexAttribArray(this.loc.fx.aSize);
      gl.vertexAttribPointer(this.loc.fx.aSize, 1, gl.FLOAT, false, fStride, 28);

      gl.uniformMatrix4fv(this.loc.fx.uViewProj, false, this.viewProjMat);
      gl.uniformMatrix4fv(this.loc.fx.uView, false, this.viewMat);
      gl.uniform1f(this.loc.fx.uPixelRatio, this.dpr);
      gl.drawArrays(gl.POINTS, 0, fxCount);

      gl.disableVertexAttribArray(this.loc.fx.aPos);
      gl.disableVertexAttribArray(this.loc.fx.aColor);
      gl.disableVertexAttribArray(this.loc.fx.aSize);
    }

    gl.depthMask(true);
  };

  AuroraEngine.prototype._render = function () {
    var gl = this.gl;
    if (!gl) return;

    if (!this.useBloom) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this._renderScenePass();
      return;
    }

    // 1. 主场景写入离屏 sceneFBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO.fbo);
    this._renderScenePass();

    // 2. 阈值提亮降采样写入 bloomFBO_A
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFBO_A.fbo);
    gl.viewport(0, 0, this.bloomFBO_A.width, this.bloomFBO_A.height);
    gl.useProgram(this.brightProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
    gl.uniform1i(this.loc.bright.uScene, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.enableVertexAttribArray(this.loc.bright.aPos);
    gl.vertexAttribPointer(this.loc.bright.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.loc.bright.aPos);

    // 3. 两轮水平+垂直可分离高斯模糊，营造柔美梦幻极光光晕
    gl.useProgram(this.blurProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.enableVertexAttribArray(this.loc.blur.aPos);
    gl.vertexAttribPointer(this.loc.blur.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.loc.blur.uTex, 0);

    var invW = 1.0 / this.bloomFBO_A.width;
    var invH = 1.0 / this.bloomFBO_A.height;

    for (var pass = 0; pass < 2; pass++) {
      var spread = pass === 0 ? 1.15 : 2.15;
      // 水平模糊 A -> B
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFBO_B.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFBO_A.tex);
      gl.uniform2f(this.loc.blur.uDir, invW * spread, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // 垂直模糊 B -> A
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFBO_A.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFBO_B.tex);
      gl.uniform2f(this.loc.blur.uDir, 0.0, invH * spread);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disableVertexAttribArray(this.loc.blur.aPos);

    // 4. 最终合成输出至屏幕
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.compositeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
    gl.uniform1i(this.loc.comp.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomFBO_A.tex);
    gl.uniform1i(this.loc.comp.uBloom, 1);
    gl.uniform1f(this.loc.comp.uBloomStrength, this.bloomStrength + this.starFlash * 0.25);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.enableVertexAttribArray(this.loc.comp.aPos);
    gl.vertexAttribPointer(this.loc.comp.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.loc.comp.aPos);
  };

  global.AuroraEngine = AuroraEngine;
})(window);
