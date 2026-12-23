// Computed here rather than reusing three's worldPosition, which only exists under some defines
vec4 surfacePosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
    surfacePosition = batchingMatrix * surfacePosition;
#endif
#ifdef USE_INSTANCING
    surfacePosition = instanceMatrix * surfacePosition;
#endif
vSurfaceWorldPos = (modelMatrix * surfacePosition).xyz;
