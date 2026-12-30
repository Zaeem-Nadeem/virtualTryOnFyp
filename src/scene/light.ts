import * as THREE from 'three';

/** What the glasses reflect: blue sky, a low warm sun, a bright window, a pale floor. */
export function daylight(r: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry();
  const add = (c: string, k: number, x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); m.scale.set(w, h, d); s.add(m); };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 p; void main(){ float y = normalize(p).y; vec3 c = mix(vec3(.52,.47,.4), vec3(.2,.34,.62), smoothstep(-.25,.7,y)); gl_FragColor = vec4(c, 1.); }' })); s.add(sky);
  add('#fff0d2', 13, -7, 8, 7, 2.6, 4, 0.3);  add('#dcebff', 2.2, 10, 4, 5, 0.3, 7, 2); add('#fff6e6', 1.6, 0, -8, 5, 14, 0.3, 9); add('#e8dcc8', 0.9, 0, 0, -9, 16, 10, 0.3);
  const g = new THREE.PMREMGenerator(r), t = g.fromScene(s, 0.01).texture; g.dispose(); return t;
}

/** Thin coated lens: lets the scene through, adds what it reflects. */
export function coatedLens(env: THREE.Texture): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: '#000', metalness: 0, roughness: 0.02, envMap: env, envMapIntensity: 0.26, transparent: true, specularIntensity: 1, ior: 1.6, depthWrite: false });
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.SrcAlphaFactor; m.opacity = 0.97; m.side = THREE.FrontSide; return m;
}
