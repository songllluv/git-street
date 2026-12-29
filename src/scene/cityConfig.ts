/**
 * Shared atmosphere constants. The generated-city shaders reproduce three's
 * FogExp2 formula by hand, so they must use the exact same colour + density as
 * the scene fog.
 */
export const SCENE_FOG_COLOR = '#0b0820'
export const SCENE_FOG_DENSITY = 0.0038

/** Chunks closer than this (AABB distance, metres) to the camera are rendered. */
export const CITY_STREAM_RADIUS_DESKTOP = 368
export const CITY_STREAM_RADIUS_MOBILE = 320
