/**
 * Base interface for texture loading options
 */
export interface TextureLoadOptions {
  repeat?: { x: number; y: number }
  anisotropy?: number
}
