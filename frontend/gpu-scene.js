(() => {
  const normalize = (vector) => {
    const length = Math.hypot(...vector) || 1;
    return vector.map((value) => value / length);
  };

  const cross = (left, right) => [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0]
  ];

  const dot = (left, right) =>
    left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

  const identity = () => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);

  const multiply = (left, right) => {
    const result = new Float32Array(16);
    for (let column = 0; column < 4; column += 1) {
      for (let row = 0; row < 4; row += 1) {
        result[column * 4 + row] =
          left[row] * right[column * 4] +
          left[4 + row] * right[column * 4 + 1] +
          left[8 + row] * right[column * 4 + 2] +
          left[12 + row] * right[column * 4 + 3];
      }
    }
    return result;
  };

  const translate = (x, y, z) => {
    const matrix = identity();
    matrix[12] = x;
    matrix[13] = y;
    matrix[14] = z;
    return matrix;
  };

  const scale = (x, y, z) => {
    const matrix = identity();
    matrix[0] = x;
    matrix[5] = y;
    matrix[10] = z;
    return matrix;
  };

  const rotateX = (angle) => {
    const matrix = identity();
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    matrix[5] = cosine;
    matrix[6] = sine;
    matrix[9] = -sine;
    matrix[10] = cosine;
    return matrix;
  };

  const rotateY = (angle) => {
    const matrix = identity();
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    matrix[0] = cosine;
    matrix[2] = -sine;
    matrix[8] = sine;
    matrix[10] = cosine;
    return matrix;
  };

  const perspective = (fieldOfView, aspect, near, far) => {
    const factor = 1 / Math.tan(fieldOfView / 2);
    const range = 1 / (near - far);
    return new Float32Array([
      factor / aspect, 0, 0, 0,
      0, factor, 0, 0,
      0, 0, (far + near) * range, -1,
      0, 0, 2 * far * near * range, 0
    ]);
  };

  const lookAt = (eye, target, up) => {
    const backward = normalize([
      eye[0] - target[0],
      eye[1] - target[1],
      eye[2] - target[2]
    ]);
    const right = normalize(cross(up, backward));
    const vertical = cross(backward, right);
    return new Float32Array([
      right[0], vertical[0], backward[0], 0,
      right[1], vertical[1], backward[1], 0,
      right[2], vertical[2], backward[2], 0,
      -dot(right, eye), -dot(vertical, eye), -dot(backward, eye), 1
    ]);
  };

  function startGpuRenderTest(canvas, durationSeconds, maxFps, maxTemperatureC, onMetrics) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance"
    });
    if (!gl) {
      throw new Error("WebGL 2 kullanılamıyor. Donanım hızlandırmasını ve ekran kartı sürücüsünü kontrol et.");
    }

    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = debugInfo
      ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    if (/swiftshader|llvmpipe|software renderer|microsoft basic render/i.test(renderer)) {
      throw new Error(`WebGL yazılım renderleyicisi kullanıyor (${renderer}); GPU testi başlatılmadı.`);
    }

    const vertexSource = `#version 300 es
      in vec3 aPosition;
      in vec3 aNormal;
      uniform mat4 uModel;
      uniform mat4 uViewProjection;
      out vec3 vNormal;
      out vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = uModel * vec4(aPosition, 1.0);
        vNormal = normalize(mat3(uModel) * aNormal);
        vWorldPosition = worldPosition.xyz;
        gl_Position = uViewProjection * worldPosition;
      }`;
    const fragmentSource = `#version 300 es
      precision highp float;
      in vec3 vNormal;
      in vec3 vWorldPosition;
      uniform vec3 uColor;
      uniform vec3 uCameraPosition;
      out vec4 outColor;
      void main() {
        vec3 normal = normalize(vNormal);
        vec3 lightDirection = normalize(vec3(-0.45, 0.82, 0.58));
        vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);
        float diffuse = max(dot(normal, lightDirection), 0.0);
        float specular = pow(max(dot(reflect(-lightDirection, normal), viewDirection), 0.0), 28.0);
        float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
        vec3 color = uColor * (0.25 + diffuse * 0.82);
        color += vec3(0.55, 0.72, 0.78) * specular * 0.42;
        color += vec3(0.12, 0.42, 0.52) * rim * 0.22;
        outColor = vec4(color, 1.0);
      }`;

    const compileShader = (type, source) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("GPU testi shader'ı oluşturulamadı.");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const error = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(`GPU testi shader'ı derlenemedi: ${error || "bilinmeyen hata"}`);
      }
      return shader;
    };

    const vertexShader = compileShader(gl.VERTEX_SHADER, vertexSource);
    let fragmentShader;
    let program;
    try {
      fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
      program = gl.createProgram();
      if (!program) throw new Error("GPU testi WebGL programı oluşturulamadı.");
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(`GPU testi programı bağlanamadı: ${gl.getProgramInfoLog(program) || "bilinmeyen hata"}`);
      }
    } catch (error) {
      gl.deleteShader(vertexShader);
      if (fragmentShader) gl.deleteShader(fragmentShader);
      if (program) gl.deleteProgram(program);
      throw error;
    }

    const modelLocation = gl.getUniformLocation(program, "uModel");
    const viewProjectionLocation = gl.getUniformLocation(program, "uViewProjection");
    const colorLocation = gl.getUniformLocation(program, "uColor");
    const cameraLocation = gl.getUniformLocation(program, "uCameraPosition");
    const positionLocation = gl.getAttribLocation(program, "aPosition");
    const normalLocation = gl.getAttribLocation(program, "aNormal");

    const makeMesh = (vertices) => {
      const vao = gl.createVertexArray();
      const buffer = gl.createBuffer();
      if (!vao || !buffer) throw new Error("GPU modeli için WebGL belleği ayrılamadı.");
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(positionLocation);
      gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(normalLocation);
      gl.vertexAttribPointer(normalLocation, 3, gl.FLOAT, false, 24, 12);
      gl.bindVertexArray(null);
      return { vao, buffer, count: vertices.length / 6 };
    };

    const pushVertex = (vertices, position, normal) => {
      vertices.push(...position, ...normal);
    };
    const pushTriangle = (vertices, points, normal) => {
      pushVertex(vertices, points[0], normal);
      pushVertex(vertices, points[1], normal);
      pushVertex(vertices, points[2], normal);
    };

    const makeBox = () => {
      const vertices = [];
      const faces = [
        [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5], [0, 0, 1]],
        [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5], [0, 0, -1]],
        [[.5, -.5, .5], [.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5], [1, 0, 0]],
        [[-.5, -.5, -.5], [-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5], [-1, 0, 0]],
        [[-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5], [-.5, .5, -.5], [0, 1, 0]],
        [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5], [0, -1, 0]]
      ];
      for (const [a, b, c, d, normal] of faces) {
        pushTriangle(vertices, [a, b, c], normal);
        pushTriangle(vertices, [a, c, d], normal);
      }
      return makeMesh(vertices);
    };

    const makeCylinder = (segments = 40) => {
      const vertices = [];
      for (let index = 0; index < segments; index += 1) {
        const first = index * Math.PI * 2 / segments;
        const second = (index + 1) * Math.PI * 2 / segments;
        const bottomA = [.5 * Math.cos(first), -.5, .5 * Math.sin(first)];
        const bottomB = [.5 * Math.cos(second), -.5, .5 * Math.sin(second)];
        const topA = [bottomA[0], .5, bottomA[2]];
        const topB = [bottomB[0], .5, bottomB[2]];
        const normalA = [Math.cos(first), 0, Math.sin(first)];
        const normalB = [Math.cos(second), 0, Math.sin(second)];
        pushVertex(vertices, bottomA, normalA);
        pushVertex(vertices, bottomB, normalB);
        pushVertex(vertices, topB, normalB);
        pushVertex(vertices, bottomA, normalA);
        pushVertex(vertices, topB, normalB);
        pushVertex(vertices, topA, normalA);
        pushTriangle(vertices, [[0, .5, 0], topA, topB], [0, 1, 0]);
        pushTriangle(vertices, [[0, -.5, 0], bottomB, bottomA], [0, -1, 0]);
      }
      return makeMesh(vertices);
    };

    const makeTorus = (majorRadius, tubeRadius, radialSegments = 48, tubeSegments = 10) => {
      const vertices = [];
      const point = (major, tube) => {
        const angle = major * Math.PI * 2 / radialSegments;
        const around = tube * Math.PI * 2 / tubeSegments;
        const normal = [
          Math.cos(around) * Math.cos(angle),
          Math.sin(around),
          Math.cos(around) * Math.sin(angle)
        ];
        return {
          position: [
            (majorRadius + tubeRadius * Math.cos(around)) * Math.cos(angle),
            tubeRadius * Math.sin(around),
            (majorRadius + tubeRadius * Math.cos(around)) * Math.sin(angle)
          ],
          normal
        };
      };
      for (let major = 0; major < radialSegments; major += 1) {
        for (let tube = 0; tube < tubeSegments; tube += 1) {
          const a = point(major, tube);
          const b = point(major + 1, tube);
          const c = point(major + 1, tube + 1);
          const d = point(major, tube + 1);
          pushVertex(vertices, a.position, a.normal);
          pushVertex(vertices, b.position, b.normal);
          pushVertex(vertices, c.position, c.normal);
          pushVertex(vertices, a.position, a.normal);
          pushVertex(vertices, c.position, c.normal);
          pushVertex(vertices, d.position, d.normal);
        }
      }
      return makeMesh(vertices);
    };

    const makeSphere = (latitudeSegments = 16, longitudeSegments = 24) => {
      const vertices = [];
      const point = (latitude, longitude) => {
        const phi = latitude * Math.PI / latitudeSegments;
        const theta = longitude * Math.PI * 2 / longitudeSegments;
        const normal = [
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta)
        ];
        return { position: normal, normal };
      };
      for (let latitude = 0; latitude < latitudeSegments; latitude += 1) {
        for (let longitude = 0; longitude < longitudeSegments; longitude += 1) {
          const a = point(latitude, longitude);
          const b = point(latitude + 1, longitude);
          const c = point(latitude + 1, longitude + 1);
          const d = point(latitude, longitude + 1);
          pushVertex(vertices, a.position, a.normal);
          pushVertex(vertices, b.position, b.normal);
          pushVertex(vertices, c.position, c.normal);
          pushVertex(vertices, a.position, a.normal);
          pushVertex(vertices, c.position, c.normal);
          pushVertex(vertices, d.position, d.normal);
        }
      }
      return makeMesh(vertices);
    };

    const makeFanBlades = (count = 8) => {
      const vertices = [];
      const outline = [
        [.18, -.07], [.40, -.20], [.72, -.24],
        [.91, -.12], [.67, -.07], [.39, .03]
      ];
      for (let blade = 0; blade < count; blade += 1) {
        const angle = blade * Math.PI * 2 / count;
        const points = outline.map(([x, z]) => [
          x * Math.cos(angle) - z * Math.sin(angle),
          z * Math.cos(angle) + x * Math.sin(angle)
        ]);
        for (let index = 1; index < points.length - 1; index += 1) {
          pushTriangle(vertices, [
            [.72 * points[0][0], 0, .72 * points[0][1]],
            [.72 * points[index][0], 0, .72 * points[index][1]],
            [.72 * points[index + 1][0], 0, .72 * points[index + 1][1]]
          ], [0, 1, 0]);
        }
      }
      return makeMesh(vertices);
    };

    const meshes = [];
    const createMesh = (builder) => {
      const mesh = builder();
      meshes.push(mesh);
      return mesh;
    };
    const box = createMesh(makeBox);
    const cylinder = createMesh(() => makeCylinder());
    const sphere = createMesh(makeSphere);
    const fanBlades = createMesh(makeFanBlades);
    const fanRim = createMesh(() => makeTorus(.67, .055));
    const fanInnerRim = createMesh(() => makeTorus(.29, .025, 36, 8));

    const objects = [];
    const add = (mesh, position, dimensions, color, angle = 0) => {
      objects.push({ mesh, position, dimensions, color, angle });
    };

    add(box, [0, -.02, 0], [4.9, .22, 1.96], [.10, .14, .17]);
    add(box, [0, .12, 0], [4.72, .08, 1.83], [.10, .23, .19]);
    add(box, [0, .19, 0], [4.76, .12, 1.88], [.09, .11, .13]);
    add(box, [0, -.17, -.96], [2.78, .08, .20], [.72, .48, .20]);
    add(box, [0, -.20, -.98], [2.32, .03, .12], [.88, .68, .31]);
    add(box, [-2.46, -.02, 0], [.12, .48, 1.82], [.35, .39, .42]);
    add(box, [-2.47, -.16, -.56], [.16, .08, .46], [.13, .16, .19]);
    add(box, [-2.47, -.16, .05], [.16, .08, .46], [.13, .16, .19]);
    add(box, [-2.47, -.16, .63], [.16, .08, .32], [.13, .16, .19]);

    for (let index = 0; index < 17; index += 1) {
      const x = -1.96 + index * .245;
      add(box, [x, .21, .87], [.045, .12, .16], [.31, .39, .43]);
    }
    for (let index = 0; index < 17; index += 1) {
      const x = -1.96 + index * .245;
      add(box, [x, .21, -.87], [.045, .12, .16], [.31, .39, .43]);
    }

    const fans = [-1.48, 0, 1.48].map((x, index) => {
      add(cylinder, [x, .27, 0], [1.40, .12, 1.40], [.035, .047, .055]);
      add(fanRim, [x, .34, 0], [1, 1, 1], [.28, .36, .40]);
      add(fanInnerRim, [x, .365, 0], [1, 1, 1], [.19, .25, .28]);
      add(cylinder, [x, .37, 0], [.49, .10, .49], [.16, .20, .23]);
      add(sphere, [x, .425, 0], [.28, .09, .28], index === 1 ? [.28, .86, .59] : [.21, .49, .61]);
      return { x, phase: index * 1.3, direction: index === 1 ? -1 : 1 };
    });

    for (const x of [-2.18, 2.18]) {
      for (const z of [-.77, .77]) {
        add(cylinder, [x, .26, z], [.10, .045, .10], [.47, .54, .58]);
      }
    }
    for (let index = 0; index < 10; index += 1) {
      const z = -.72 + index * .16;
      add(box, [-.78, .235, z], [.31, .025, .025], [.14, .35, .38]);
    }

    const cameraPosition = [3.8, 3.9, 5.0];
    const projection = perspective(Math.PI / 4.7, canvas.width / canvas.height, .1, 40);
    const view = lookAt(cameraPosition, [0, .02, 0], [0, 1, 0]);
    const viewProjection = multiply(projection, view);
    const resourceBuffers = meshes;
    gl.useProgram(program);
    gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
    gl.uniform3fv(cameraLocation, cameraPosition);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(.025, .045, .06, 1);

    const draw = (mesh, model, color) => {
      gl.bindVertexArray(mesh.vao);
      gl.uniformMatrix4fv(modelLocation, false, model);
      gl.uniform3fv(colorLocation, color);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    };
    const compose = (root, position, dimensions, angle = 0) =>
      multiply(
        root,
        multiply(
          translate(...position),
          multiply(rotateY(angle), scale(...dimensions))
        )
      );

    let finishTest = () => {};
    const session = {
      stop: (message) => {
        session.stopMessage = message;
        finishTest("stopped");
      },
      stopMessage: ""
    };
    const promise = new Promise((resolve) => {
      let finished = false;
      let frameId;
      let startTime;
      let previousFrameTime;
      let lastTelemetryTime = 0;
      let telemetryRequestPending = false;
      let frameCount = 0;
      let fpsWindowFrames = 0;
      let fpsWindowStart;
      let totalFrameMs = 0;
      let hottestTemperature = null;
      const finish = (reason, temperature = hottestTemperature, error = "") => {
        if (finished) return;
        finished = true;
        cancelAnimationFrame(frameId);
        for (const mesh of resourceBuffers) {
          gl.deleteBuffer(mesh.buffer);
          gl.deleteVertexArray(mesh.vao);
        }
        gl.deleteProgram(program);
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);
        const elapsedMs = Math.max(0, performance.now() - (startTime ?? performance.now()));
        onMetrics?.(null, null, hottestTemperature);
        resolve({
          reason,
          stopMessage: session.stopMessage,
          renderer,
          frames: frameCount,
          elapsedMs,
          averageFps: elapsedMs > 0 ? frameCount / (elapsedMs / 1000) : 0,
          averageFrameMs: frameCount ? totalFrameMs / frameCount : 0,
          hottestTemperature: temperature,
          error
        });
      };
      finishTest = finish;
      const checkTemperature = async () => {
        if (telemetryRequestPending || finished) return;
        telemetryRequestPending = true;
        lastTelemetryTime = performance.now();
        try {
          const telemetry = await window.pcsecure.getGraphicsTelemetry();
          const temperatures = telemetry.map((gpu) => gpu.temperatureC).filter(Number.isFinite);
          if (temperatures.length) {
            hottestTemperature = Math.max(hottestTemperature ?? temperatures[0], ...temperatures);
          }
          onMetrics?.(null, telemetry, hottestTemperature);
          if (hottestTemperature !== null && hottestTemperature >= maxTemperatureC) {
            finish("temperature", hottestTemperature);
          }
        } catch (error) {
          finish("telemetry-error", null, error.message || String(error));
        } finally {
          telemetryRequestPending = false;
        }
      };
      const drawFrame = (now) => {
        if (finished) return;
        if (gl.isContextLost()) {
          finish("context-lost", null);
          return;
        }
        if (startTime === undefined) {
          startTime = now;
          previousFrameTime = now;
          fpsWindowStart = now;
          void checkTemperature();
        }
        if (now - startTime >= durationSeconds * 1000) {
          finish("completed");
          return;
        }
        const interval = 1000 / maxFps;
        if (now - previousFrameTime >= interval) {
          const delta = now - previousFrameTime;
          previousFrameTime = now;
          totalFrameMs += delta;
          frameCount += 1;
          fpsWindowFrames += 1;
          const elapsedSeconds = (now - startTime) / 1000;
          const root = multiply(rotateY(elapsedSeconds * .24), rotateX(-.13));
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          for (const object of objects) {
            draw(
              object.mesh,
              compose(root, object.position, object.dimensions, object.angle),
              object.color
            );
          }
          for (const fan of fans) {
            draw(
              fanBlades,
              compose(root, [fan.x, .355, 0], [1, 1, 1], fan.phase + elapsedSeconds * fan.direction * 3.2),
              [.46, .57, .61]
            );
          }
          if (now - fpsWindowStart >= 500) {
            const fps = fpsWindowFrames * 1000 / (now - fpsWindowStart);
            onMetrics?.(fps, null, hottestTemperature);
            fpsWindowFrames = 0;
            fpsWindowStart = now;
          }
          if (now - lastTelemetryTime >= 1000) void checkTemperature();
        }
        frameId = requestAnimationFrame(drawFrame);
      };
      frameId = requestAnimationFrame(drawFrame);
    });
    return { promise, session };
  }

  window.pcsecureGpuScene = Object.freeze({ startGpuRenderTest });
})();
