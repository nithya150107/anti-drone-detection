export type ThreatCategory = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'NEGLIGIBLE';
export type ClassificationVerdict = 'DRONE DETECTED' | 'NON-THREAT DETECTED';

export interface EnvironmentalMetrics {
  altitudeM: number;
  altitudeFt: number;
  ambientTempC: number;
  windChillC: number;
  windSpeedKmh: number;
  windDirection: string;
  windAngleDeg: number;
  airPressureKpa: number;
  lowDensityCompActive: boolean;
  batteryTempC: number;
  batteryHeaterActive: boolean;
  humidityPercent: number;
}

export interface ThermalSubsystem {
  id: string;
  name: string;
  location: string;
  currentTempC: number;
  targetTempC: number;
  powerWatts: number;
  isActive: boolean;
  isAuto: boolean;
  status: 'NOMINAL' | 'HEATING' | 'CRITICAL_COLD' | 'OVERHEAT';
}

export interface HardeningDiagnostics {
  cableRigidityIndex: number; // 0 - 100%
  motorStrainIndex: number; // 0 - 100%
  gimbalDriftUrad: number; // micro-radians
  gimbalMaxToleranceUrad: number; // 15 urad
  gimbalJitterHz: number;
  subsystems: ThermalSubsystem[];
  sensorDriftCompensations: {
    lowAirDensityRF: boolean;
    highWindVibrationNotch: boolean;
    thermalDriftAutoCal: boolean;
  };
}

export interface TargetTrack {
  id: string;
  name: string;
  verdict: ClassificationVerdict;
  subClass: string;
  distanceM: number;
  velocityKmh: number;
  elevationDeg: number;
  azimuthDeg: number;
  altitudeAglM: number;
  closingSpeedMs: number;
  threatLevel: ThreatCategory;
  confidencePercent: number;
  sources: {
    radar: boolean;
    eo: boolean;
    ir: boolean;
    rf: boolean;
  };
  status: 'TRACKING' | 'ENGAGING' | 'JAMMED' | 'NEUTRALIZED' | 'DISMISSED';
  timeToImpactSec: number;
  lat: number;
  lng: number;
  radarX: number; // Normalized -1 to 1
  radarY: number; // Normalized -1 to 1
  history: { x: number; y: number }[];
  detectionTime: string;
}

export interface AIModelTelemetry {
  modelName: string;
  backbone: string;
  inferenceLatencyMs: number;
  opticalConfidence: number;
  thermalConfidence: number;
  fusionScore: number;
  npuUtilization: number;
  lastClassifiedTarget: string;
}

export interface SensorConsensus {
  radar: { active: boolean; locked: boolean; confidence: number; snrDb: number; band: string };
  eoCamera: { active: boolean; locked: boolean; confidence: number; zoom: string; fovDeg: number };
  irThermal: { active: boolean; locked: boolean; confidence: number; palette: string; deltaK: number };
  rfScanner: { active: boolean; locked: boolean; confidence: number; detectedFreq: string; protocol: string };
  consensusPercentage: number;
  fusionEngine: string;
}

export interface NeutralizationControls {
  // Soft kill
  rfJammer24Active: boolean;
  rfJammer58Active: boolean;
  gnssSpoofingActive: boolean;
  jammerPowerWatts: number; // 0 - 100W
  jammerBeamwidthDeg: number;
  gnssSpoofMode: 'RETURN_TO_HOME_SPOOF' | 'DRIFT_BIAS' | 'NO-FLY_ZONE_INJECT';
  // Hard kill
  laserArmed: boolean;
  laserReady: boolean;
  laserCapacitorPercent: number;
  laserTempC: number;
  laserFiring: boolean;
  laserOutputKw: number;
  netInterceptorArmed: boolean;
  netCanistersAvailable: number;
  // ROE
  roeMode: 'MANUAL_STRICT' | 'SEMI_AUTOMATIC' | 'FULL_AUTO_DEFENSE';
}

export type ActiveTab = 'detection' | 'hardening' | 'radar' | 'neutralization';
export type HUDColorMode = 'cyan' | 'emerald' | 'amber' | 'crimson';
export type ThemeMode = 'light' | 'dark';
