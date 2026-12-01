"use strict";

const homeEye = vec3(0, 0, 10);
const tilt = mult(rotateZ(20), mult(rotateY(24), rotateX(24)));

// 한 빔을 x=0에서 나눈 뒤, 정답 카메라 E에서 각 꼭짓점 P로 향하는
// 광선 위의 E + k(P-E)에 배치한다. 원근 투영에서는 k가 약분된다.
function makeBeam(xMin, xMax, k) {
  const corners = [];
  for (const x of [xMin, xMax]) {
    for (const [y, z] of [[-.53, -.53], [.53, -.53], [.53, .53], [-.53, .53]]) {
      const point = mult(tilt, vec4(x, y, z, 1)).slice(0, 3);
      corners.push(mix(homeEye, point, k));
    }
  }
  return corners;
}

const beams = [makeBeam(-3.05, 0, 0.84), makeBeam(0, 3.05, 1.16)];
// 각 끝의 네 꼭짓점은 같은 순서로 돈다. 같은 번호끼리 이으면 옆면이 된다.
const faces = [
  [0, 1, 2, 3], [4, 5, 6, 7],
  [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]
];
const faceTones = [.58, .68, .72, 1.22, 1, .66];
const edges = [0,1, 1,2, 2,3, 3,0, 4,5, 5,6, 6,7, 7,4, 0,4, 1,5, 2,6, 3,7];

function start() {
  const byId = id => document.getElementById(id);
  const canvas = byId("scene");
  const gl = WebGLUtils.setupWebGL(canvas, { antialias: true });
  if (!gl) return;
  const program = initShaders(gl, "vertex", "fragment");
  if (program === -1) {
    byId("error").textContent = "셰이더를 준비할 수 없습니다.";
    byId("error").hidden = false;
    return;
  }
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, "aPosition");
  const matrix = gl.getUniformLocation(program, "uViewProjection");
  const color = gl.getUniformLocation(program, "uColor");
  gl.enableVertexAttribArray(position);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(234 / 255, 240 / 255, 237 / 255, 1);

  // 두 조각은 같은 인덱스를 사용하고 위치 버퍼만 바꾼다.
  const buffers = beams.map(corners => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, flatten(corners), gl.STATIC_DRAW);
    return buffer;
  });
  const triangles = faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  const indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array([...triangles, ...edges]), gl.STATIC_DRAW);

  let yaw = 0, pitch = 0;
  function render() {
    const aspect = canvas.width / canvas.height;
    // 좁은 화면에서는 가로 시야도 확보한다.
    const halfHeight = Math.max(2.8, 4.65 / aspect);
    const fov = 2 * Math.atan(halfHeight / homeEye[2]) * 180 / Math.PI;
    const projection = byId("ortho").checked
      ? ortho(-halfHeight * aspect, halfHeight * aspect, -halfHeight, halfHeight, 0.1, 30)
      : perspective(fov, aspect, 0.1, 30);
    const eye = scale(homeEye[2], vec3(
      Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)
    ));
    const view = lookAt(eye, vec3(0, 0, 0), vec3(0, 1, 0));
    gl.uniformMatrix4fv(matrix, false, flatten(mult(projection, view)));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const parts = byId("parts").checked;
    byId("legend").hidden = !parts;
    buffers.forEach((buffer, piece) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
      const base = piece === 1 && parts ? vec3(.80, .43, .20) : vec3(.10, .53, .49);
      if (byId("wire").checked) {
        gl.uniform3fv(color, scale(.72, base));
        gl.drawElements(gl.LINES, edges.length, gl.UNSIGNED_BYTE, triangles.length);
      } else {
        faceTones.forEach((tone, face) => {
          gl.uniform3fv(color, scale(tone, base));
          gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_BYTE, face * 6);
        });
      }
    });
  }

  function orbit(dx, dy) {
    yaw += dx;
    pitch = Math.max(-1.48, Math.min(1.48, pitch + dy));
    render();
  }

  let drag = null;
  canvas.onpointerdown = event => {
    if (drag || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  canvas.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return;
    orbit((drag.x - event.clientX) * .009, (event.clientY - drag.y) * .009);
    drag.x = event.clientX;
    drag.y = event.clientY;
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onkeydown = event => {
    const steps = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, .15], ArrowDown: [0, -.15] };
    if (!steps[event.key]) return;
    event.preventDefault();
    orbit(...steps[event.key]);
  };

  document.querySelectorAll("input").forEach(input => { input.onchange = render; });
  byId("reset").onclick = () => {
    yaw = pitch = 0;
    byId("perspective").checked = true;
    byId("wire").checked = byId("parts").checked = false;
    render();
  };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    gl.viewport(0, 0, canvas.width, canvas.height);
    render();
  }
  window.addEventListener("resize", resize);
  resize();
}

start();
