export interface RadarFrame {
  time: number;
  path: string;
  kind: "past" | "nowcast";
}

export interface RadarMetadata {
  host: string;
  generated: number;
  frames: RadarFrame[];
}
