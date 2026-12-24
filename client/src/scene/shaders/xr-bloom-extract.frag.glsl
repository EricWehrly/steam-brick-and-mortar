uniform sampler2D sceneColor;
uniform sampler2D sceneDepth;
uniform sampler2D maskDepth;
uniform vec4 eyeUvTransform;
uniform float depthEpsilon;
varying vec2 vUv;

// Keeps the scene's colour only where a bloom mesh is the frontmost thing.
void main() {
    vec2 sceneUv = eyeUvTransform.xy + vUv * eyeUvTransform.zw;
    float mask = texture2D(maskDepth, vUv).r;
    bool isVisibleBloom = mask < 1.0 && mask <= texture2D(sceneDepth, sceneUv).r + depthEpsilon;
    gl_FragColor = isVisibleBloom ? texture2D(sceneColor, sceneUv) : vec4(0.0);
}
