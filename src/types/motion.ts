export type VideoLanguage = 'auto' | 'ar' | 'en';

export type ResolvedLanguage = 'ar' | 'en';

export type AspectRatio = '16:9' | '9:16' | '1:1';

export type TransitionType = 'mixed' | 'fade' | 'slide' | 'zoom' | 'wipe' | 'flip';

export type ExportQuality = '720p' | '1080p';

export type VideoRole = 'main' | 'embedded';

export type SceneType =
  | 'logo_intro'
  | 'kinetic_typography'
  | 'website_showcase'
  | 'feature_cards'
  | 'metric_impact'
  | 'video_clip'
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

export interface UploadedVideoAsset {
  id: string;
  name: string;
  objectUrl: string;
  duration: number;
  thumbnailDataUrl: string;
  role: VideoRole;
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
  overlayImageIndex?: number;
  frameStyle?: 'clean' | 'browser';
  videoIndex?: number;
  clipStart?: number;
  sceneColors?: VideoColors;
  designVariant?: number;
  showLogo?: boolean;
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
  externalVideos?: Array<{
    name: string;
    duration: number;
    role: VideoRole;
    thumbnailDataUrl?: string;
  }>;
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
