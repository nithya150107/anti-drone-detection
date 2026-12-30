import {
  EnvironmentalMetrics,
  HardeningDiagnostics,
  TargetTrack,
  AIModelTelemetry,
  SensorConsensus,
  NeutralizationControls,
  ClassificationVerdict
} from '../types/haads';

export const INITIAL_ENVIRONMENT: EnvironmentalMetrics = {
  altitudeM: 4500,
  altitudeFt: 14760,
  ambientTempC: -25.0,
  windChillC: -38.4,
  windSpeedKmh: 42,
  windDirection: 'NE',
  windAngleDeg: 45,
  airPressureKpa: 57.5,
  lowDensityCompActive: true,
  batteryTempC: 18.2,
  batteryHeaterActive: true,
  humidityPercent: 14,
};

export const INITIAL_HARDENING: HardeningDiagnostics = {
  cableRigidityIndex: 68, // % strain due to -25C
  motorStrainIndex: 72,
  gimbalDriftUrad: 4.8,
  gimbalMaxToleranceUrad: 15.0,
  gimbalJitterHz: 18.2,
  subsystems: [
    {
      id: 'lens',
      name: 'Optical/MWIR Lens Defrost Jacket',
      location: 'Gimbal Optical Head',
      currentTempC: 14.5,
      targetTempC: 15.0,
      powerWatts: 45,
      isActive: true,
      isAuto: true,
      status: 'NOMINAL',
    },
    {
      id: 'battery',
      name: 'LiFePO4 Power Thermal Jacket',
      location: 'Base Unit Core',
      currentTempC: 18.2,
      targetTempC: 20.0,
      powerWatts: 85,
      isActive: true,
      isAuto: true,
      status: 'HEATING',
    },
    {
      id: 'servo',
      name: 'Azimuth/Elevation Servo Heater',
      location: 'Pedestal Drive Unit',
      currentTempC: 12.0,
      targetTempC: 15.0,
      powerWatts: 65,
      isActive: true,
      isAuto: true,
      status: 'HEATING',
    },
    {
      id: 'cryo',
      name: 'MWIR Detector Cryo-Stirling Unit',
      location: 'Thermal Sensor Dewar',
      currentTempC: -196.0,
      targetTempC: -196.0,
      powerWatts: 110,
      isActive: true,
      isAuto: true,
      status: 'NOMINAL',
    },
  ],
  sensorDriftCompensations: {
    lowAirDensityRF: true,
    highWindVibrationNotch: true,
    thermalDriftAutoCal: true,
  },
};

export const INITIAL_TARGETS: TargetTrack[] = [
  {
    id: 'TGT-DR-092',
    name: 'Quadcopter FPV (Militant Improvised)',
    verdict: 'DRONE DETECTED',
    subClass: 'Quadcopter FPV',
    distanceM: 1420,
    velocityKmh: 48,
    elevationDeg: 14.2,
    azimuthDeg: 54,
    altitudeAglM: 185,
    closingSpeedMs: 13.3,
    threatLevel: 'CRITICAL',
    confidencePercent: 96.8,
    sources: { radar: true, eo: true, ir: true, rf: true },
    status: 'TRACKING',
    timeToImpactSec: 106,
    lat: 34.2891,
    lng: 77.5812,
    radarX: 0.38,
    radarY: -0.28,
    history: [
      { x: 0.48, y: -0.35 },
      { x: 0.44, y: -0.32 },
      { x: 0.41, y: -0.30 },
      { x: 0.38, y: -0.28 },
    ],
    detectionTime: '20:06:14 IST',
  },
  {
    id: 'TGT-UAV-104',
    name: 'Fixed-Wing Reconnaissance UAV',
    verdict: 'DRONE DETECTED',
    subClass: 'Fixed-Wing',
    distanceM: 2780,
    velocityKmh: 92,
    elevationDeg: 8.7,
    azimuthDeg: 312,
    altitudeAglM: 420,
    closingSpeedMs: 25.5,
    threatLevel: 'HIGH',
    confidencePercent: 91.4,
    sources: { radar: true, eo: true, ir: true, rf: false },
    status: 'TRACKING',
    timeToImpactSec: 109,
    lat: 34.312,
    lng: 77.534,
    radarX: -0.58,
    radarY: -0.62,
    history: [
      { x: -0.72, y: -0.75 },
      { x: -0.65, y: -0.68 },
      { x: -0.58, y: -0.62 },
    ],
    detectionTime: '20:07:02 IST',
  },
  {
    id: 'TGT-BIO-018',
    name: 'Himalayan Golden Eagle (Aquila chrysaetos)',
    verdict: 'NON-THREAT DETECTED',
    subClass: 'Himalayan Golden Eagle',
    distanceM: 890,
    velocityKmh: 34,
    elevationDeg: 28.5,
    azimuthDeg: 168,
    altitudeAglM: 410,
    closingSpeedMs: 4.2,
    threatLevel: 'NEGLIGIBLE',
    confidencePercent: 98.2,
    sources: { radar: true, eo: true, ir: true, rf: false },
    status: 'TRACKING',
    timeToImpactSec: 211,
    lat: 34.271,
    lng: 77.592,
    radarX: 0.08,
    radarY: 0.28,
    history: [
      { x: 0.05, y: 0.24 },
      { x: 0.07, y: 0.26 },
      { x: 0.08, y: 0.28 },
    ],
    detectionTime: '20:04:45 IST',
  },
  {
    id: 'TGT-ENV-005',
    name: 'Ridge Wind-Blown Snow Spume Clutter',
    verdict: 'NON-THREAT DETECTED',
    subClass: 'Cloud/Snow Clutter',
    distanceM: 3400,
    velocityKmh: 18,
    elevationDeg: 4.1,
    azimuthDeg: 220,
    altitudeAglM: 240,
    closingSpeedMs: 0.0,
    threatLevel: 'NEGLIGIBLE',
    confidencePercent: 94.1,
    sources: { radar: true, eo: false, ir: true, rf: false },
    status: 'DISMISSED',
    timeToImpactSec: 999,
    lat: 34.265,
    lng: 77.545,
    radarX: -0.52,
    radarY: 0.61,
    history: [
      { x: -0.52, y: 0.61 }
    ],
    detectionTime: '20:02:11 IST',
  }
];

export const INITIAL_AI_TELEMETRY: AIModelTelemetry = {
  modelName: 'YOLOv8n-HA (High-Altitude Optimized) + ResNet-50 ViT Ensemble',
  backbone: 'DRDO-CAIR Custom Edge-NPU FP16 Quantized',
  inferenceLatencyMs: 9.4,
  opticalConfidence: 97.2,
  thermalConfidence: 96.1,
  fusionScore: 96.8,
  npuUtilization: 41,
  lastClassifiedTarget: 'TGT-DR-092 [Quadcopter FPV]',
};

export const INITIAL_CONSENSUS: SensorConsensus = {
  radar: { active: true, locked: true, confidence: 96.2, snrDb: 22.4, band: 'S-Band 3D AESA' },
  eoCamera: { active: true, locked: true, confidence: 97.4, zoom: '8.4x Continuous', fovDeg: 4.2 },
  irThermal: { active: true, locked: true, confidence: 95.8, palette: 'Ironbow MWIR', deltaK: 14.8 },
  rfScanner: { active: true, locked: true, confidence: 88.6, detectedFreq: '2.448 GHz / FHSS', protocol: 'OcuSync / ExpressLRS' },
  consensusPercentage: 94.5,
  fusionEngine: 'Adaptive Extended Kalman Filter (AEKF) + Hungarian Track Associator',
};

export const INITIAL_NEUTRALIZATION: NeutralizationControls = {
  rfJammer24Active: false,
  rfJammer58Active: false,
  gnssSpoofingActive: false,
  jammerPowerWatts: 45,
  jammerBeamwidthDeg: 28,
  gnssSpoofMode: 'RETURN_TO_HOME_SPOOF',
  laserArmed: false,
  laserReady: true,
  laserCapacitorPercent: 98,
  laserTempC: 38.4,
  laserFiring: false,
  laserOutputKw: 30,
  netInterceptorArmed: false,
  netCanistersAvailable: 4,
  roeMode: 'SEMI_AUTOMATIC',
};

export interface TestSamplePreset {
  id: string;
  name: string;
  category: 'DRONE' | 'NON-THREAT';
  description: string;
  altitudeCondition: string;
  subClass: string;
  verdict: ClassificationVerdict;
  confidence: number;
  opticalScore: number;
  thermalScore: number;
  latencyMs: number;
  svgIcon: string;
  opticalColor: string;
  thermalColor: string;
  boundingDetails: {
    targetId: string;
    distance: string;
    velocity: string;
    elevation: string;
    azimuth: string;
    dimensions: string;
  };
}

export const TEST_IMAGE_PRESETS: TestSamplePreset[] = [
  {
    id: 'preset-quad',
    name: 'Quadcopter FPV in Sub-Zero Snow Blizzard',
    category: 'DRONE',
    description: '4-rotor carbon-frame micro drone with battery warming pack and RF transponder operating below freezing line.',
    altitudeCondition: '4,520m AMSL / -24°C / Snow flurry background',
    subClass: 'Quadcopter FPV (Armed IED Mount)',
    verdict: 'DRONE DETECTED',
    confidence: 97.4,
    opticalScore: 98.1,
    thermalScore: 96.5,
    latencyMs: 9.2,
    svgIcon: 'quadcopter',
    opticalColor: '#38bdf8',
    thermalColor: '#ef4444',
    boundingDetails: {
      targetId: 'TGT-DR-092',
      distance: '1,420 m',
      velocity: '48 km/h',
      elevation: '+14.2°',
      azimuth: '054° (NE)',
      dimensions: '42 x 42 cm',
    }
  },
  {
    id: 'preset-fixed',
    name: 'Stealth Fixed-Wing Recon Drone',
    category: 'DRONE',
    description: 'Delta-wing electric surveillance UAV gliding along high Himalayan mountain ridgelines.',
    altitudeCondition: '4,850m AMSL / Low air pressure 54 kPa / Headwind 52 km/h',
    subClass: 'Fixed-Wing Reconnaissance UAV',
    verdict: 'DRONE DETECTED',
    confidence: 94.8,
    opticalScore: 93.6,
    thermalScore: 95.9,
    latencyMs: 10.8,
    svgIcon: 'fixedwing',
    opticalColor: '#38bdf8',
    thermalColor: '#f97316',
    boundingDetails: {
      targetId: 'TGT-UAV-104',
      distance: '2,780 m',
      velocity: '92 km/h',
      elevation: '+08.7°',
      azimuth: '312° (NW)',
      dimensions: '180 x 110 cm',
    }
  },
  {
    id: 'preset-eagle',
    name: 'Himalayan Golden Eagle (Aquila chrysaetos)',
    category: 'NON-THREAT',
    description: 'High-altitude raptor utilizing thermal updrafts over mountain crests. Micro-Doppler wing-beat signature detected.',
    altitudeCondition: '4,600m AMSL / Gliding on thermal updrafts',
    subClass: 'Himalayan Golden Eagle (Bio-Avian)',
    verdict: 'NON-THREAT DETECTED',
    confidence: 98.6,
    opticalScore: 99.2,
    thermalScore: 97.8,
    latencyMs: 8.5,
    svgIcon: 'eagle',
    opticalColor: '#10b981',
    thermalColor: '#fbbf24',
    boundingDetails: {
      targetId: 'TGT-BIO-018',
      distance: '890 m',
      velocity: '34 km/h',
      elevation: '+28.5°',
      azimuth: '168° (SSE)',
      dimensions: 'Wingspan 2.2 m',
    }
  },
  {
    id: 'preset-swarm',
    name: 'Micro-UAV Swarm Drone',
    category: 'DRONE',
    description: 'Miniaturized coordinated autonomous scout unit flying in formation through mountain pass.',
    altitudeCondition: '4,480m AMSL / High turbulence pass',
    subClass: 'Micro-UAV Swarm Element',
    verdict: 'DRONE DETECTED',
    confidence: 92.1,
    opticalScore: 91.0,
    thermalScore: 93.4,
    latencyMs: 11.4,
    svgIcon: 'swarm',
    opticalColor: '#38bdf8',
    thermalColor: '#ef4444',
    boundingDetails: {
      targetId: 'TGT-SWM-003',
      distance: '1,150 m',
      velocity: '38 km/h',
      elevation: '+11.8°',
      azimuth: '078° (ENE)',
      dimensions: '18 x 18 cm',
    }
  },
  {
    id: 'preset-clutter',
    name: 'Ridge Snow Blizzard & Cloud Clutter',
    category: 'NON-THREAT',
    description: 'High-velocity wind lifting snow spume off rocky peaks, creating optical noise and cold particulate clouds.',
    altitudeCondition: '4,700m AMSL / Wind gust 65 km/h / Cold particulate',
    subClass: 'Ridge Snow Spume & Cloud Noise',
    verdict: 'NON-THREAT DETECTED',
    confidence: 96.2,
    opticalScore: 95.1,
    thermalScore: 97.4,
    latencyMs: 8.1,
    svgIcon: 'cloud',
    opticalColor: '#94a3b8',
    thermalColor: '#64748b',
    boundingDetails: {
      targetId: 'TGT-ENV-005',
      distance: '3,400 m',
      velocity: '18 km/h',
      elevation: '+04.1°',
      azimuth: '220° (SW)',
      dimensions: 'Diffuse 45 x 20 m',
    }
  }
];
