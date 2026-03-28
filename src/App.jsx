import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Play, Square, FastForward, Plus, Ambulance as AmbulanceIcon, Car, Bike, Truck, Bus } from 'lucide-react';

const CONFIG = {
  ROAD_WIDTH: 200,
  STOP_LINE_OFFSET: 120,
  MIN_GAP: 30,
  SIM_STEP: 2,
  SIGNAL_PHASES: {
    GREEN: 5000,
    YELLOW: 2000,
    RED: 5000
  },
  VEHICLE_TYPES: {
    car: { length: 40, width: 25, color: '#3b82f6', speed: 2.0, icon: Car },
    bike: { length: 25, width: 15, color: '#10b981', speed: 2.0, icon: Bike },
    truck: { length: 70, width: 30, color: '#f59e0b', speed: 2.0, icon: Truck },
    bus: { length: 80, width: 32, color: '#8b5cf6', speed: 2.0, icon: Bus },
    ambulance: { length: 45, width: 28, color: '#ef4444', speed: 2.0, icon: AmbulanceIcon, isEmergency: true }
  }
};

const App = () => {
  const [vehicles, setVehicles] = useState([]);
  const [signalState, setSignalState] = useState('north-green'); // Corrected initial state
  const [isPaused, setIsPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState(1);
  const [spawnType, setSpawnType] = useState('car');
  const [spawnQty, setSpawnQty] = useState(5);
  const requestRef = useRef();
  const lastTimeRef = useRef();
  const nextId = useRef(0);

  // Signal control logic (4-Phase Clockwise: N -> E -> S -> W)
  useEffect(() => {
    const sequence = [
      { state: 'north-green', next: 'north-yellow', duration: CONFIG.SIGNAL_PHASES.GREEN },
      { state: 'north-yellow', next: 'east-green', duration: CONFIG.SIGNAL_PHASES.YELLOW },
      { state: 'east-green', next: 'east-yellow', duration: CONFIG.SIGNAL_PHASES.GREEN },
      { state: 'east-yellow', next: 'south-green', duration: CONFIG.SIGNAL_PHASES.YELLOW },
      { state: 'south-green', next: 'south-yellow', duration: CONFIG.SIGNAL_PHASES.GREEN },
      { state: 'south-yellow', next: 'west-green', duration: CONFIG.SIGNAL_PHASES.YELLOW },
      { state: 'west-green', next: 'west-yellow', duration: CONFIG.SIGNAL_PHASES.GREEN },
      { state: 'west-yellow', next: 'north-green', duration: CONFIG.SIGNAL_PHASES.YELLOW },
    ];

    let current = sequence.find(s => s.state === signalState);
    const timer = setTimeout(() => {
      if (!isPaused) setSignalState(current.next);
    }, current.duration / simSpeed);

    return () => clearTimeout(timer);
  }, [signalState, isPaused, simSpeed]);

  // Add vehicles to simulation (Updated to support specific types)
  const addVehicles = useCallback((count, specificType = null) => {
    const directions = ['north', 'south', 'east', 'west'];
    const types = Object.keys(CONFIG.VEHICLE_TYPES);

    const newVehicles = Array.from({ length: count }).map(() => {
      const direction = directions[Math.floor(Math.random() * directions.length)];
      const type = specificType || types[Math.floor(Math.random() * types.length)];
      const id = nextId.current++;

      const turnChoices = ['straight', 'straight', 'straight', 'left', 'right'];
      const turnDecision = turnChoices[Math.floor(Math.random() * turnChoices.length)];

      const LANE_OFFSET = 45;
      let x, y, rotation;
      // Setup initial positions outside screen boundaries
      switch (direction) {
        case 'north':
          x = window.innerWidth / 2 + LANE_OFFSET;
          y = -100 - (Math.random() * 200);
          rotation = 180;
          break;
        case 'south':
          x = window.innerWidth / 2 - LANE_OFFSET;
          y = window.innerHeight + 100 + (Math.random() * 200);
          rotation = 0;
          break;
        case 'east':
          x = window.innerWidth + 100 + (Math.random() * 200);
          y = window.innerHeight / 2 + LANE_OFFSET;
          rotation = 270;
          break;
        case 'west':
          x = -100 - (Math.random() * 200);
          y = window.innerHeight / 2 - LANE_OFFSET;
          rotation = 90;
          break;
      }

      return {
        id, type, x, y, direction, rotation,
        speed: 0,
        targetSpeed: CONFIG.VEHICLE_TYPES[type].speed,
        length: CONFIG.VEHICLE_TYPES[type].length,
        turnDecision,
        turningState: 'before',
        turnProgress: 0,
        turnPath: null, // P0, P1, P2
        initialRotation: rotation
      };
    });

    setVehicles(prev => [...prev, ...newVehicles]);
  }, []);

  const animate = useCallback((time) => {
    if (isPaused) return;

    setVehicles(prev => {
      return prev.map(v => {
        let { x, y, speed, targetSpeed, direction } = v;
        const centerX = window.innerWidth / 2;
        const centerY = window.innerHeight / 2;
        let nextX = x;
        let nextY = y;
        let newTurningState = v.turningState;
        let newRotation = v.rotation;

        // Professional Stop Line Logic (Glide to a perfect halt)
        let isAtStopLine = false;
        const stopOffset = CONFIG.STOP_LINE_OFFSET;

        // Single-side Green checks
        const isNGreen = signalState === 'north-green' || signalState === 'north-yellow';
        const isSGreen = signalState === 'south-green' || signalState === 'south-yellow';
        const isEGreen = signalState === 'east-green' || signalState === 'east-yellow';
        const isWGreen = signalState === 'west-green' || signalState === 'west-yellow';

        let approachSpeedMultiplier = 1;

        if (v.turningState === 'before') {
          // Front-aligned distance checks
          const halfLen = v.length / 2;

          // North Entry (Moving Down: y increasing)
          if (direction === 'north' && !isNGreen) {
            const frontY = y + halfLen;
            const dist = (centerY - stopOffset) - frontY;
            if (dist > 0 && dist < 200) {
              approachSpeedMultiplier = Math.max(0, dist / 150);
              if (dist < 5) isAtStopLine = true;
            } else if (dist <= 0) isAtStopLine = true;
          }
          // South Entry (Moving Up: y decreasing)
          if (direction === 'south' && !isSGreen) {
            const frontY = y - halfLen;
            const dist = frontY - (centerY + stopOffset);
            if (dist > 0 && dist < 200) {
              approachSpeedMultiplier = Math.max(0, dist / 150);
              if (dist < 5) isAtStopLine = true;
            } else if (dist <= 0) isAtStopLine = true;
          }
          // West Entry (Moving Right: x increasing)
          if (direction === 'west' && !isWGreen) {
            const frontX = x + halfLen;
            const dist = (centerX - stopOffset) - frontX;
            if (dist > 0 && dist < 200) {
              approachSpeedMultiplier = Math.max(0, dist / 150);
              if (dist < 5) isAtStopLine = true;
            } else if (dist <= 0) isAtStopLine = true;
          }
          // East Entry (Moving Left: x decreasing)
          if (direction === 'east' && !isEGreen) {
            const frontX = x - halfLen;
            const dist = frontX - (centerX + stopOffset);
            if (dist > 0 && dist < 200) {
              approachSpeedMultiplier = Math.max(0, dist / 150);
              if (dist < 5) isAtStopLine = true;
            } else if (dist <= 0) isAtStopLine = true;
          }
        }

        // Turning Logic
        const LANE_OFFSET = 45;

        if (newTurningState === 'before') {
          const inZone = (
            (direction === 'north' && y >= centerY - stopOffset) ||
            (direction === 'south' && y <= centerY + stopOffset) ||
            (direction === 'west' && x >= centerX - stopOffset) ||
            (direction === 'east' && x <= centerX + stopOffset)
          );

          if (inZone && !isAtStopLine) {
            if (v.turnDecision === 'straight') {
              newTurningState = 'after';
            } else {
              newTurningState = 'turning';
              // Initialize Bezier Path
              let p0 = { x, y };
              let p1 = { x: centerX, y: centerY };
              let p2 = { x, y };

              if (direction === 'north') {
                p1 = { x: centerX + LANE_OFFSET, y: v.turnDecision === 'left' ? centerY - LANE_OFFSET : centerY + LANE_OFFSET };
                p2 = { x: v.turnDecision === 'left' ? centerX + 200 : centerX - 200, y: v.turnDecision === 'left' ? centerY - LANE_OFFSET : centerY + LANE_OFFSET };
              } else if (direction === 'south') {
                p1 = { x: centerX - LANE_OFFSET, y: v.turnDecision === 'left' ? centerY + LANE_OFFSET : centerY - LANE_OFFSET };
                p2 = { x: v.turnDecision === 'left' ? centerX - 200 : centerX + 200, y: v.turnDecision === 'left' ? centerY + LANE_OFFSET : centerY - LANE_OFFSET };
              } else if (direction === 'west') {
                p1 = { x: v.turnDecision === 'left' ? centerX - LANE_OFFSET : centerX + LANE_OFFSET, y: centerY - LANE_OFFSET };
                p2 = { x: v.turnDecision === 'left' ? centerX - LANE_OFFSET : centerX + LANE_OFFSET, y: v.turnDecision === 'left' ? centerY - 200 : centerY + 200 };
              } else if (direction === 'east') {
                p1 = { x: v.turnDecision === 'left' ? centerX + LANE_OFFSET : centerX - LANE_OFFSET, y: centerY + LANE_OFFSET };
                p2 = { x: v.turnDecision === 'left' ? centerX + LANE_OFFSET : centerX - LANE_OFFSET, y: v.turnDecision === 'left' ? centerY + 200 : centerY - 200 };
              }
              v.turnPath = { p0, p1, p2 };
            }
          }
        }

        if (newTurningState === 'turning' && v.turnPath) {
          const { p0, p1, p2 } = v.turnPath;

          // Calculate approximate path length for constant speed
          const dist1 = Math.sqrt(Math.pow(p1.x - p0.x, 2) + Math.pow(p1.y - p0.y, 2));
          const dist2 = Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
          const approxLength = dist1 + dist2;

          v.turnProgress += (speed / approxLength) * simSpeed;
          const t = Math.min(1, v.turnProgress);

          // Quadratic Bezier Formula
          nextX = Math.pow(1 - t, 2) * p0.x + 2 * (1 - t) * t * p1.x + Math.pow(t, 2) * p2.x;
          nextY = Math.pow(1 - t, 2) * p0.y + 2 * (1 - t) * t * p1.y + Math.pow(t, 2) * p2.y;

          // Tangent for rotation
          const tangentX = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
          const tangentY = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
          newRotation = Math.atan2(tangentY, tangentX) * (180 / Math.PI) + 90;

          if (t >= 1) {
            newTurningState = 'after';
          }
        }

        // Collision avoidance (Refined for uniform gaps)
        const inFront = prev.find(other => {
          if (other.id === v.id) return false;
          const dx = other.x - nextX;
          const dy = other.y - nextY;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > 200) return false; // Optimization

          const otherType = CONFIG.VEHICLE_TYPES[other.type];
          // Size-aware gap: current half-length + other half-length + safety gap
          const minSafeDist = (v.length / 2 + otherType.length / 2) + CONFIG.MIN_GAP;

          const angleToOther = Math.atan2(dy, dx) * 180 / Math.PI;
          const relativeAngle = (angleToOther - (newRotation - 90) + 540) % 360 - 180;

          return dist < minSafeDist && Math.abs(relativeAngle) < 35;
        });

        let newSpeed = speed;
        if (isAtStopLine || inFront) {
          newSpeed = Math.max(0, speed - 0.2);
        } else {
          // Dynamic target speed based on approach distance to red light
          const dynamicTarget = targetSpeed * simSpeed * approachSpeedMultiplier;
          if (speed > dynamicTarget) {
            newSpeed = Math.max(dynamicTarget, speed - 0.1);
          } else {
            newSpeed = Math.min(dynamicTarget, speed + 0.1);
          }
        }

        const radians = (newRotation - 90) * (Math.PI / 180);
        let finalX = nextX;
        let finalY = nextY;

        // Only apply base movement vector if NOT in the special 'turning' state
        if (newTurningState !== 'turning') {
          finalX = nextX + Math.cos(radians) * newSpeed;
          finalY = nextY + Math.sin(radians) * newSpeed;
        }

        return { ...v, x: finalX, y: finalY, speed: newSpeed, rotation: newRotation, turningState: newTurningState };
      }).filter(v => {
        // Remove offscreen vehicles
        return v.x > -500 && v.x < window.innerWidth + 500 && v.y > -500 && v.y < window.innerHeight + 500;
      });
    });

    requestRef.current = requestAnimationFrame(animate);
  }, [isPaused, signalState, simSpeed]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current);
  }, [animate]);

  return (
    <div className="simulation-container" style={{ position: 'relative', width: '100%', height: '100%', background: '#1a1d23', overflow: 'hidden' }}>
      {/* Background/Grass */}
      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: '200px', background: '#2d3436' }}>
        <div style={{ background: '#243b32', borderBottom: '4px solid #1a2a24', borderRight: '4px solid #1a2a24' }}></div>
        <div style={{ background: '#243b32', borderBottom: '4px solid #1a2a24', borderLeft: '4px solid #1a2a24' }}></div>
        <div style={{ background: '#243b32', borderTop: '4px solid #1a2a24', borderRight: '4px solid #1a2a24' }}></div>
        <div style={{ background: '#243b32', borderTop: '4px solid #1a2a24', borderLeft: '4px solid #1a2a24' }}></div>
      </div>

      {/* Roads */}
      <div className="intersection" style={{
        position: 'absolute',
        top: '50%', left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '200px', height: '200px',
        background: '#34495e',
        zIndex: 1
      }}>
        {/* Road Extensions */}
        <div style={{ position: 'absolute', top: '-1000px', left: 0, width: '100%', height: '1000px', background: '#34495e', borderLeft: '3px solid white', borderRight: '3px solid white' }}>
          <div style={{ position: 'absolute', left: '50%', top: 0, height: '100%', borderLeft: '4px dashed #f1c40f' }}></div>
        </div>
        <div style={{ position: 'absolute', bottom: '-1000px', left: 0, width: '100%', height: '1000px', background: '#34495e', borderLeft: '3px solid white', borderRight: '3px solid white' }}>
          <div style={{ position: 'absolute', left: '50%', top: 0, height: '100%', borderLeft: '4px dashed #f1c40f' }}></div>
        </div>
        <div style={{ position: 'absolute', left: '-1000px', top: 0, width: '1000px', height: '100%', background: '#34495e', borderTop: '3px solid white', borderBottom: '3px solid white' }}>
          <div style={{ position: 'absolute', top: '50%', left: 0, width: '100%', borderTop: '4px dashed #f1c40f' }}></div>
        </div>
        <div style={{ position: 'absolute', right: '-1000px', top: 0, width: '1000px', height: '100%', background: '#34495e', borderTop: '3px solid white', borderBottom: '3px solid white' }}>
          <div style={{ position: 'absolute', top: '50%', left: 0, width: '100%', borderTop: '4px dashed #f1c40f' }}></div>
        </div>

        {/* Zebra Crossings */}
        {['top', 'bottom', 'left', 'right'].map(pos => (
          <div key={pos} style={{
            position: 'absolute',
            ...(pos === 'top' && { top: -20, left: 0, width: '100%', height: '20px' }),
            ...(pos === 'bottom' && { bottom: -20, left: 0, width: '100%', height: '20px' }),
            ...(pos === 'left' && { left: -20, top: 0, width: '20px', height: '100%' }),
            ...(pos === 'right' && { right: -20, top: 0, width: '20px', height: '100%' }),
            background: 'repeating-linear-gradient(90deg, #fff, #fff 10px, transparent 10px, transparent 20px)'
          }}></div>
        ))}
      </div>

      {/* Deluxe Industrial Signals (Placed exactly as per the scribbled screenshot) */}
      {/* North Entry Signal (Moved further back into the right-side grass) */}
      <Signal
        light={signalState.startsWith('north') ? (signalState.includes('green') ? 'green' : 'yellow') : 'red'}
        label="NORTH"
        style={{ top: 'calc(50% - 230px)', left: 'calc(50% + 120px)', transform: 'rotate(180deg)' }}
      />
      {/* South Entry Signal (Moved further back into the right-side grass) */}
      <Signal
        light={signalState.startsWith('south') ? (signalState.includes('green') ? 'green' : 'yellow') : 'red'}
        label="SOUTH"
        style={{ top: 'calc(50% + 110px)', left: 'calc(50% - 150px)', transform: 'rotate(360deg)' }}
      />
      {/* West Entry Signal (Moved further back into the right-side grass) */}
      <Signal
        light={signalState.startsWith('west') ? (signalState.includes('green') ? 'green' : 'yellow') : 'red'}
        label="WEST"
        style={{ top: 'calc(50% - 190px)', left: 'calc(50% - 200px)', transform: 'rotate(90deg)' }}
      />
      {/* East Entry Signal (Moved further back into the right-side grass) */}
      <Signal
        light={signalState.startsWith('east') ? (signalState.includes('green') ? 'green' : 'yellow') : 'red'}
        label="EAST"
        style={{ top: 'calc(50% + 80px)', left: 'calc(50% + 150px)', transform: 'rotate(270deg)' }}
      />

      {/* Vehicles */}
      {vehicles.map(v => (
        <Vehicle key={v.id} data={v} />
      ))}

      {/* Top Right Controls (System Settings) */}
      <div className="glass" style={{ position: 'absolute', top: 20, right: 20, padding: '20px', color: 'white', zIndex: 100, display: 'flex', flexDirection: 'column', gap: '15px', minWidth: '220px' }}>
        <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600 }}>System Control</h2>
        <div style={{ display: 'flex', gap: '10px' }}>
          <ControlButton onClick={() => setIsPaused(!isPaused)} icon={isPaused ? Play : Square} label={isPaused ? 'Resume' : 'Pause'} />
          <ControlButton onClick={() => setSimSpeed(s => s === 1 ? 2 : 1)} icon={FastForward} label={`Speed x${simSpeed}`} active={simSpeed > 1} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <button onClick={() => addVehicles(2)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', padding: '10px', borderRadius: '8px', color: 'white', cursor: 'pointer', fontSize: '0.8rem' }}>+2 Mix</button>
          <button onClick={() => addVehicles(5)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', padding: '10px', borderRadius: '8px', color: 'white', cursor: 'pointer', fontSize: '0.8rem' }}>+5 Mix</button>
        </div>
        <div style={{ fontSize: '0.8rem', opacity: 0.7 }}>Active Vehicles: {vehicles.length}</div>
      </div>

      {/* Bottom Left Controls (Vehicle Garage Spawner) */}
      <div className="glass" style={{ position: 'absolute', bottom: 20, left: 20, padding: '20px', color: 'white', zIndex: 100, display: 'flex', flexDirection: 'column', gap: '15px' }}>
        <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600 }}>Garage Selection</h2>

        {/* Type Selector Icons */}
        <div style={{ display: 'flex', gap: '8px', background: 'rgba(0,0,0,0.2)', padding: '8px', borderRadius: '12px' }}>
          {Object.entries(CONFIG.VEHICLE_TYPES).map(([type, cfg]) => {
            const Icon = cfg.icon;
            const isSelected = spawnType === type;
            return (
              <button
                key={type}
                onClick={() => setSpawnType(type)}
                style={{
                  background: isSelected ? cfg.color : 'rgba(255,255,255,0.05)',
                  border: isSelected ? `2px solid #fff` : '2px solid transparent',
                  padding: '12px',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  color: '#fff',
                  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                  boxShadow: isSelected ? `0 0 15px ${cfg.color}` : 'none',
                  transform: isSelected ? 'scale(1.1)' : 'scale(1)'
                }}
                title={type.charAt(0).toUpperCase() + type.slice(1)}
              >
                <Icon size={22} />
              </button>
            );
          })}
        </div>

        {/* Quantity and Spawn Action */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(255,255,255,0.05)', padding: '5px 12px', borderRadius: '25px' }}>
            <button onClick={() => setSpawnQty(q => Math.max(1, q - 1))} style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)', border: 'none', color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>-</button>
            <div style={{ width: '30px', textAlign: 'center', fontSize: '1.1rem', fontWeight: 'bold' }}>{spawnQty}</div>
            <button onClick={() => setSpawnQty(q => Math.min(25, q + 1))} style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(255,255,255,0.1)', border: 'none', color: 'white', cursor: 'pointer', fontWeight: 'bold' }}>+</button>
          </div>

          <button
            onClick={() => addVehicles(spawnQty, spawnType)}
            style={{
              background: CONFIG.VEHICLE_TYPES[spawnType].color,
              border: 'none',
              padding: '12px 25px',
              borderRadius: '25px',
              color: 'white',
              fontWeight: 'bold',
              cursor: 'pointer',
              boxShadow: `0 4px 15px ${CONFIG.VEHICLE_TYPES[spawnType].color}66`,
              transition: 'transform 0.2s',
              display: 'flex',
              alignItems: 'center',
              gap: '10px'
            }}
            onMouseDown={e => e.currentTarget.style.transform = 'scale(0.95)'}
            onMouseUp={e => e.currentTarget.style.transform = 'scale(1)'}
          >
            <Plus size={18} />
            SPAWN {spawnQty} {spawnType.toUpperCase()}{spawnQty > 1 ? 'S' : ''}
          </button>
        </div>
      </div>
    </div>
  );
};

const Signal = ({ light, style, label }) => (
  <div style={{ position: 'absolute', zIndex: 60, ...style, transformOrigin: 'center' }}>
    {/* Deluxe Safety Striped Pole */}
    <div style={{
      position: 'absolute',
      bottom: -35,
      left: '50%',
      transform: 'translateX(-50%)',
      width: '10px',
      height: '110px',
      background: 'repeating-linear-gradient(45deg, #f1c40f 0, #f1c40f 10px, #2c3e50 10px, #2c3e50 20px)',
      borderRadius: '2px',
      border: '1px solid #1a1a1a',
      boxShadow: '2px 5px 10px rgba(0,0,0,0.4)',
      zIndex: -1
    }} />

    {/* High-End Signal Assembly with Reflective Backplate */}
    <div style={{
      width: '42px', height: '105px',
      background: '#000',
      borderRadius: '6px',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      padding: '4px',
      border: '2px solid #f1c40f', // Reflective yellow rim
      boxShadow: '0 0 10px rgba(241, 196, 15, 0.3), 0 10px 20px rgba(0,0,0,0.6)',
      position: 'relative',
      zIndex: 1
    }}>
      {/* Internal Housing */}
      <div style={{
        flex: 1,
        background: '#111',
        borderRadius: '4px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-around',
        padding: '5px 0'
      }}>
        {['red', 'yellow', 'green'].map((c) => (
          <div key={c} style={{ position: 'relative', width: '24px', height: '24px', alignSelf: 'center' }}>
            {/* 3D Visor */}
            <div style={{ position: 'absolute', top: -5, left: -2, width: '28px', height: '12px', background: '#050505', borderRadius: '14px 14px 0 0', zIndex: 2 }} />
            {/* Glass Lens Bulb */}
            <div style={{
              width: '100%', height: '100%', borderRadius: '50%',
              background: light === c ?
                `radial-gradient(circle at 30% 30%, ${c === 'red' ? '#ff3b30' : c === 'yellow' ? '#f1c40f' : '#2ecc71'}, #000)` :
                'radial-gradient(circle at 30% 30%, #222, #000)',
              boxShadow: light === c ?
                `0 0 25px ${c === 'red' ? '#ff3b30' : c === 'yellow' ? '#f1c40f' : '#2ecc71'}, inset 0 0 10px rgba(255,255,255,0.4)` :
                'inset 0 0 5px #000',
              border: `1px solid ${light === c ? 'rgba(255,255,255,0.2)' : '#333'}`,
              transition: 'all 0.3s'
            }} />
          </div>
        ))}
      </div>
    </div>
  </div>
);

const Vehicle = ({ data }) => {
  const vType = CONFIG.VEHICLE_TYPES[data.type];
  const isEmergency = vType.isEmergency;

  return (
    <div style={{
      position: 'absolute',
      left: data.x,
      top: data.y,
      width: vType.width,
      height: vType.length,
      background: 'transparent',
      transform: `translate(-50%, -50%) rotate(${data.rotation}deg)`,
      zIndex: 10,
    }}>
      {/* Vehicle Shadow */}
      <div style={{ position: 'absolute', bottom: -4, left: 4, right: 0, top: 0, background: 'rgba(0,0,0,0.3)', borderRadius: '4px', filter: 'blur(3px)' }} />

      {/* Wheels */}
      {['tl', 'tr', 'bl', 'br', 'ml', 'mr'].map((pos, i) => {
        if ((pos === 'ml' || pos === 'mr') && data.type !== 'bus' && data.type !== 'truck') return null;
        let style = { position: 'absolute', width: '6px', height: '10px', background: '#1a1a1a', borderRadius: '1px' };
        if (pos.startsWith('t')) style.top = '15%'; else if (pos.startsWith('b')) style.bottom = '15%'; else style.top = '45%';
        if (pos.endsWith('l')) style.left = '-3px'; else style.right = '-3px';
        return <div key={i} style={style} />;
      })}

      {/* Main Body */}
      <div style={{
        width: '100%', height: '100%',
        background: `linear-gradient(135deg, ${vType.color}, ${vType.color}dd)`,
        borderRadius: '6px',
        border: '1px solid rgba(0,0,0,0.1)',
        overflow: 'hidden',
        position: 'relative',
        boxShadow: 'inset 0 0 10px rgba(0,0,0,0.1)'
      }}>
        {/* Windshield / Windows */}
        {data.type === 'car' && (
          <>
            <div style={{ position: 'absolute', top: '15%', left: '10%', right: '10%', height: '15%', background: '#222', borderRadius: '4px 4px 2px 2px', border: '1px solid rgba(255,255,255,0.1)' }} />
            <div style={{ position: 'absolute', bottom: '15%', left: '15%', right: '15%', height: '10%', background: '#222', borderRadius: '2px 2px 4px 4px' }} />
          </>
        )}
        {data.type === 'bus' && (
          <div style={{ position: 'absolute', top: '5%', bottom: '5%', left: '15%', right: '15%', display: 'flex', flexDirection: 'column', gap: '3px' }}>
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} style={{ flex: 1, background: 'rgba(0,0,0,0.4)', borderRadius: '1px' }} />
            ))}
          </div>
        )}
        {(data.type === 'truck') && (
          <>
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '30%', background: 'rgba(255,255,255,0.05)', borderRadius: '4px 4px 0 0', borderBottom: '2px solid rgba(0,0,0,0.3)' }} />
            <div style={{ position: 'absolute', top: '5%', left: '15%', right: '15%', height: '15%', background: '#111', borderRadius: '2px' }} />
          </>
        )}
        {isEmergency && (
          <div style={{ position: 'absolute', top: '30%', left: '10%', right: '10%', height: '8px', background: '#fff', animation: 'blink 0.2s infinite', display: 'flex' }}>
            <div style={{ flex: 1, background: '#ff3b30' }} /><div style={{ flex: 1, background: '#007aff' }} />
          </div>
        )}

        {/* Headlights (Always at top of body) */}
        <div style={{ position: 'absolute', top: -1, left: '10%', width: '6px', height: '4px', background: '#fff', borderRadius: '50%', boxShadow: '0 0 8px #fff' }} />
        <div style={{ position: 'absolute', top: -1, right: '10%', width: '6px', height: '4px', background: '#fff', borderRadius: '50%', boxShadow: '0 0 8px #fff' }} />

        {/* Taillights (Always at bottom of body) */}
        <div style={{ position: 'absolute', bottom: -1, left: '15%', width: '5px', height: '3px', background: '#ff3b30', borderRadius: '50%', boxShadow: '0 0 5px #ff3b30' }} />
        <div style={{ position: 'absolute', bottom: -1, right: '15%', width: '5px', height: '3px', background: '#ff3b30', borderRadius: '50%', boxShadow: '0 0 5px #ff3b30' }} />
      </div>

      <style>{`
        @keyframes blink { 0% { opacity: 0.8; } 50% { opacity: 1; } 100% { opacity: 0.8; } }
      `}</style>
    </div>
  );
};

const ControlButton = ({ onClick, icon: Icon, label, active }) => (
  <button onClick={onClick} style={{
    flex: 1,
    background: active ? '#3b82f6' : 'rgba(255,255,255,0.1)',
    border: '1px solid rgba(255,255,255,0.2)',
    borderRadius: '12px',
    padding: '12px',
    color: 'white',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '5px',
    transition: 'all 0.2s'
  }}>
    <Icon size={20} />
    <span style={{ fontSize: '0.7rem' }}>{label}</span>
  </button>
);

export default App;
