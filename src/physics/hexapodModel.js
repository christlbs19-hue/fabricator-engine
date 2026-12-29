// hexapodModel.js — turns the hexapod's parts into MJCF (MuJoCo's XML).
//
// Each leg has three motors:
//   swing: turns the whole leg forward/back (axis points up)
//   lift:  raises the thigh (0° = straight down, positive = outward and up)
//   knee:  folds the shin back in, just like the single leg

import { legAngles } from './hexapodGait.js';

const DEG = Math.PI / 180;
export const JOINTS = ['swing', 'lift', 'knee'];
const LIMITS = { swing: [-60, 60], lift: [-30, 150], knee: [0, 155] }; // degrees

export function buildHexapodXML(robot) {
  const { body, hipLink, thigh, shin, foot, motor, motorBody } = robot;
  const [bx, by, bz] = body.size.map((s) => s / 2); // MuJoCo boxes use HALF sizes
  const stand = legAngles(robot, robot.legs[0], 0, 0, 0);

  const joint = (name, axis, i) => {
    const [lo, hi] = LIMITS[name];
    return `<joint name="${name}_${i}" type="hinge" axis="${axis}"
      range="${(lo - 5) * DEG} ${(hi + 5) * DEG}" armature="${motor.rotorInertia}"
      frictionloss="${motor.gearFriction ?? 0}"/>`;
  };
  // A motor's housing: a small cylinder lying along the axis it turns.
  const housing = (name, i, pos, turn) =>
    `<geom name="${name}_motor_${i}" type="cylinder" pos="${pos}" euler="${turn}"
      size="${motorBody.radius} ${motorBody.length / 2}" mass="${motorBody.mass}"/>`;
  const sideways = `${90 * DEG} 0 0`;
  const tube = (part, to) =>
    `<geom type="capsule" fromto="0 0 0 ${to}" size="${part.radius}" mass="${part.mass}" rgba="0.75 0.78 0.82 1"/>`;

  const leg = ({ x, y, angleDeg }, i) => `
      <body name="hip_${i}" pos="${x} ${y} 0" euler="0 0 ${angleDeg * DEG}">
        ${joint('swing', '0 0 1', i)}
        ${housing('swing', i, '0 0 0', '0 0 0')}
        ${tube(hipLink, `${hipLink.length} 0 0`)}
        <body name="thigh_${i}" pos="${hipLink.length} 0 0">
          ${joint('lift', '0 -1 0', i)}
          ${housing('lift', i, '0 0 0', sideways)}
          ${tube(thigh, `0 0 ${-thigh.length}`)}
          <body name="shin_${i}" pos="0 0 ${-thigh.length}">
            ${joint('knee', '0 1 0', i)}
            ${housing('knee', i, '0 0 0', sideways)}
            ${tube(shin, `0 0 ${-shin.length}`)}
            <geom name="foot_${i}" type="sphere" pos="0 0 ${-shin.length}" size="${foot.radius}"
                  mass="${foot.mass}" priority="1" friction="${foot.friction} 0.005 0.0001"/>
            <site name="foot_site_${i}" pos="0 0 ${-shin.length}" size="${foot.radius * 1.1}"/>
          </body>
        </body>
      </body>`;

  // Same motor as the single leg: a spring toward the target with a hard torque limit.
  const actuator = (name, i) =>
    `<position name="${name}_${i}" joint="${name}_${i}" kp="${motor.stiffness}" kv="${motor.damping}"
       forcelimited="true" forcerange="${-motor.maxTorque} ${motor.maxTorque}"
       ctrllimited="true" ctrlrange="${LIMITS[name][0] * DEG} ${LIMITS[name][1] * DEG}"/>`;

  const standAngles = robot.legs.map(() => stand.map((a) => a * DEG).join(' ')).join(' ');
  const bodyZ = robot.standHeight + foot.radius; // feet exactly touching the floor

  return `
<mujoco model="fabricator-hexapod">
  <compiler angle="radian" autolimits="true"/>
  <option timestep="0.001" cone="elliptic" integrator="implicitfast" gravity="0 0 -9.81"/>
  <default>
    <!-- Robot parts (type 2) hit the floor (type 1) but not each other. -->
    <geom contype="2" conaffinity="1" condim="3"/>
  </default>

  <worldbody>
    <geom name="floor" type="plane" size="2 2 0.1" contype="1" conaffinity="2" friction="0.5 0.005 0.0001"/>
    <body name="body" pos="0 0 ${bodyZ}">
      <!-- A FREE joint: nothing holds the body up except the legs, so it can fall over. -->
      <freejoint name="free"/>
      <geom name="body_geom" type="box" size="${bx} ${by} ${bz}" mass="${body.mass}" rgba="0.85 0.55 0.2 1"/>
      <!-- Weightless white stripe on top that shows which end is the front. -->
      <geom name="nose" type="box" pos="${bx * 0.85} 0 ${bz}" size="0.006 ${by * 0.7} 0.002"
            mass="0" contype="0" conaffinity="0" rgba="0.95 0.97 1 1"/>
      <site name="middle" pos="0 0 0"/>
      ${robot.legs.map(leg).join('')}
    </body>
  </worldbody>

  <actuator>${robot.legs.map((_, i) => JOINTS.map((j) => actuator(j, i)).join('')).join('')}</actuator>

  <sensor>
    ${robot.legs.map((_, i) => `
    <touch site="foot_site_${i}"/>
    <framelinvel objtype="site" objname="foot_site_${i}"/>
    <frameangvel objtype="site" objname="foot_site_${i}"/>`).join('')}
    <!-- Balance sensor in the middle of the body, used by the electronics page -->
    <accelerometer site="middle"/>
    <gyro site="middle"/>
  </sensor>

  <keyframe>
    <!-- qpos: body position (3), body rotation as a quaternion (4), then 18 joint angles -->
    <key name="stand" qpos="0 0 ${bodyZ} 1 0 0 0 ${standAngles}" ctrl="${standAngles}"/>
  </keyframe>
</mujoco>`;
}
