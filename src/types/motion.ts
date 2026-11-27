export type VideoLanguage = 'auto' | 'ar' | 'en';

export type ResolvedLanguage = 'ar' | 'en';

export type AspectRatio = '16:9' | '9:16' | '1:1';

export type TransitionType = 'mixed' | 'fade' | 'slide' | 'zoom' | 'wipe' | 'flip';

export type ExportQuality = '720p' | '1080p';

export type SceneType =
  | 'logo_intro'
  | 'kinetic_typography'
  | 'website_showcase'
  | 'feature_cards'
  | 'metric_impact'
  | 'cta_outro';

export interface VideoColors {
  id: string;
  name: string;
  background: string;
  surface: string;
  primary: string;
  accent: string;
  text: string;
}

export interface MotionScene {
  id: string;
  type: SceneType;
  duration: number;
  headline: string;
  subheadline: string;
  caption: string;
  badgeText?: string;
  bullets?: string[];
  statValue?: string;
  statLabel?: string;
  imageIndex?: number;
  focusPoint?: {
    x: number;
    y: number;
  };
}

export interface StoryboardPlan {
  brandName: string;
  tagline: string;
  detectedLanguage: ResolvedLanguage;
  scenes: MotionScene[];
}

export interface GenerateStoryboardRequest {
  prompt: string;
  language: VideoLanguage;
  durationSeconds: number;
  aspectRatio: AspectRatio;
  transitionStyle: TransitionType;
  colors: VideoColors;
  logoDataUrl?: string | null;
  screenshotDataUrls?: string[];
}

export interface ProjectTemplate {
  id: string;
  title: string;
  category: string;
  prompt: string;
  language: VideoLanguage;
  durationSeconds: number;
  aspectRatio: AspectRatio;
  colorPresetId: string;
}
