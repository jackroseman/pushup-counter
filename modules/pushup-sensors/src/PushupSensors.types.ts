export type JointPoint = {
  x: number;
  y: number;
  confidence: number;
};

export type PoseEvent = {
  tracked: boolean;
  timestamp: number;
  nose?: JointPoint;
  leftShoulder?: JointPoint;
  rightShoulder?: JointPoint;
  leftElbow?: JointPoint;
  rightElbow?: JointPoint;
  leftWrist?: JointPoint;
  rightWrist?: JointPoint;
};

export type PosePreviewViewProps = {
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
};

export type PoseTrackingErrorEvent = {
  message: string;
};

export type GravityEvent = {
  /** Core Motion gravity vector in g, device frame (+z out of the screen). Flat, screen up = (0, 0, -1). */
  x: number;
  y: number;
  z: number;
  timestamp: number;
};

export type PushupSensorsModuleEvents = {
  onPose: (event: PoseEvent) => void;
  onPoseTrackingError: (event: PoseTrackingErrorEvent) => void;
  onGravity: (event: GravityEvent) => void;
};
