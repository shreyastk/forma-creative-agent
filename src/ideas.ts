import type { Brief } from '../shared/types'

export const ideas = [
  {
    id: 'amber',
    name: 'Product shot',
    prompt:
      'Photograph an amber perfume bottle with a black spherical cap on a burnt orange plinth. Hard afternoon light, long shadows and a warm apricot backdrop.',
  },
  {
    id: 'coast',
    name: 'Coastal drive',
    prompt:
      'Create a cinematic overhead shot of a red vintage coupé winding along a Mediterranean cliff road. Frame it with pine branches and turquoise water, with subtle 35mm grain.',
  },
  {
    id: 'portrait',
    name: 'Fashion editorial',
    prompt:
      'Create a sunlit fashion portrait in profile, mirrored blue sports glasses, bright orange collar and a clear blue sky. Use a close crop and crisp highlights.',
  },
  {
    id: 'orbit',
    name: 'Surreal landscape',
    prompt:
      'Imagine a polished chrome sphere hovering over a meadow of pink wildflowers, reflecting distant mountains and candy-pink clouds in soft evening light.',
  },
]
export type Draft = Omit<Brief, 'conversation' | 'reference'>
export const empty: Draft = { prompt: '', mode: 'Auto', ratio: 'Auto' }
