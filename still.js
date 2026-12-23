// A picture at rest gets finer than one drawing can make it: each further drawing is moved by a part of a pixel, and all are
// averaged. Thin things (leaves, wires, far windows, cables) lose their steps and stop glittering. Works on what is on the screen.
const VS = `out vec2 vQ; void main(){ vQ = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vQ*2. - 1., 0., 1.); }`;
// Averaged as light, not as screen values, so that bright edges keep their weight
const ADD = `in vec2 vQ; out vec4 o; uniform sampler2D uImg; uniform float uW; void main(){ vec3 c = texelFetch(uImg, ivec2(gl_FragCoord.xy), 0).rgb; o = vec4(c*c, uW); }`;
const SHOW = `in vec2 vQ; out vec4 o; uniform sampler2D uImg; void main(){ o = vec4(sqrt(max(texelFetch(uImg, ivec2(gl_FragCoord.xy), 0).rgb, 0.)) + (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5)/255., 1.); }`;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export function makeStill(gl, { program, head }) {
  const add = program(gl, head + VS, head + ADD), show = program(gl, head + VS, head + SHOW), vao = gl.createVertexArray(), fb = gl.createFramebuffer(); let W = 0, H = 0, shot = null, sum = null, n = 0;
  const tex = (fmt, w, h) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; };
  const free = () => { if (shot) gl.deleteTexture(shot); if (sum) gl.deleteTexture(sum); shot = sum = null; W = H = n = 0; };
  return {
    get n() { return n; }, free, reset() { n = 0; },
    // Where to move the next drawing, in pixels from the middle
    shift: () => n ? [halton(n, 2) - .5, halton(n, 3) - .5] : [0, 0],
    // Takes the picture just drawn to the screen, and puts the average so far there instead
    take(w, h) {
      if (w !== W || h !== H || !shot) { free(); W = w; H = h; shot = tex(gl.RGB8, w, h); sum = tex(gl.RGBA16F, w, h); }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shot); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
      gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.viewport(0, 0, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(add.p); gl.uniform1i(add.u.uImg, 0); gl.uniform1f(add.u.uW, 1 / ++n); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, sum); gl.useProgram(show.p); gl.uniform1i(show.u.uImg, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindVertexArray(null);
    },
  };
}
