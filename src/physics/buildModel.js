// buildModel.js — turns the parts catalogue into an MJCF model (MuJoCo's XML).
//
// WHY generate XML in code instead of writing a fixed .xml file: when you add a
// longer thigh or a stronger motor to parts.js, the model rebuilds itself.

import { footToAngles } from './kinematics.js';

const DEG = Math.PI / 180;

// The pose the leg starts in (and returns to on Reset / Stand):
// the foot sits directly under the hip, about 15 cm down.
export const STAND_HEIGHT = 0.15; // m, hip-to-foot-centre distance

export function standPose(robot) {
  return footToAngles(0, -STAND_HEIGHT, robot.thigh.length, robot.shin.length);
}

export function buildLegXML(robot) {
  const { body, thigh, shin, foot, hipMotor, kneeMotor } = robot;
  const pose = standPose(robot);
  const [bx, by, bz] = body.size.map((s) => s / 2); // MuJoCo boxes use HALF sizes
  // Start with the foot exactly touching the floor.
  const bodyZ = STAND_HEIGHT + foot.radius + bz;

  // A position motor = a spring toward the target (kp) plus a brake (kv),
  // and "forcerange" is the hard torque limit: the motor can NEVER push harder.
  const motor = (name, joint, m, lo, hi) =>
    `<position name="${name}" joint="${joint}" kp="${m.stiffness}" kv="${m.damping}"
       forcelimited="true" forcerange="${-m.maxTorque} ${m.maxTorque}"
       ctrllimited="true" ctrlrange="${lo * DEG} ${hi * DEG}"/>`;

  return `
<mujoco model="fabricator-leg">
  <!-- angles in radians everywhere so there is never any doubt -->
  <compiler angle="radian" autolimits="true"/>
  <!-- 0.5 ms steps + "elliptic" friction: with 1 ms and the default friction the
       foot vibrated against slippery floors and the leg crept along by itself.
       tests/leg.test.js checks that this stays fixed. -->
  <option timestep="0.0005" cone="elliptic" integrator="implicitfast" gravity="0 0 -9.81"/>

  <default>
    <!-- Collision filter: robot parts (type 2) hit the floor (type 1) but not each other. -->
    <geom contype="2" conaffinity="1" condim="3"/>
  </default>

  <worldbody>
    <light pos="0 -0.5 1" dir="0 0.5 -1"/>
    <geom name="floor" type="plane" size="2 2 0.1" contype="1" conaffinity="2"
          friction="0.5 0.005 0.0001" rgba="0.3 0.32 0.36 1"/>

    <body name="body" pos="0 0 ${bodyZ}">
      <!-- Two sliding joints and NO rotation joint: the body can move
           forward/back (x) and up/down (z) but can never tip over. -->
      <joint name="slide_x" type="slide" axis="1 0 0" damping="${robot.railDamping}"/>
      <joint name="slide_z" type="slide" axis="0 0 1" damping="${robot.railDamping}"/>
      <geom name="body_geom" type="box" size="${bx} ${by} ${bz}" mass="${body.mass}"
            rgba="0.85 0.55 0.2 1"/>

      <body name="thigh" pos="0 0 ${-bz}">
        <!-- axis -y: a positive hip angle swings the thigh FORWARD -->
        <joint name="hip" type="hinge" axis="0 -1 0" range="${-70 * DEG} ${100 * DEG}"
               armature="${hipMotor.rotorInertia}"/>
        <geom name="thigh_geom" type="capsule" fromto="0 0 0 0 0 ${-thigh.length}"
              size="${thigh.radius}" mass="${thigh.mass}" rgba="0.75 0.78 0.82 1"/>

        <body name="shin" pos="0 0 ${-thigh.length}">
          <!-- axis +y: a positive knee angle folds the shin BACKWARD -->
          <joint name="knee" type="hinge" axis="0 1 0" range="${-5 * DEG} ${155 * DEG}"
                 armature="${kneeMotor.rotorInertia}"/>
          <geom name="shin_geom" type="capsule" fromto="0 0 0 0 0 ${-shin.length}"
                size="${shin.radius}" mass="${shin.mass}" rgba="0.75 0.78 0.82 1"/>
          <!-- priority=1: the FOOT's friction is used for foot-floor contact,
               so the friction slider has full control. -->
          <geom name="foot_geom" type="sphere" pos="0 0 ${-shin.length}" size="${foot.radius}"
                mass="${foot.mass}" priority="1" friction="${foot.friction} 0.005 0.0001"
                rgba="0.15 0.15 0.15 1"/>
          <!-- A slightly larger invisible "site" used by the touch sensor. -->
          <site name="foot_site" pos="0 0 ${-shin.length}" size="${foot.radius * 1.1}"/>
        </body>
      </body>
    </body>
  </worldbody>

  <actuator>
    ${motor('hip_motor', 'hip', hipMotor, -60, 90)}
    ${motor('knee_motor', 'knee', kneeMotor, 0, 150)}
  </actuator>

  <sensor>
    <touch name="foot_touch" site="foot_site"/>
    <framelinvel name="foot_vel" objtype="site" objname="foot_site"/>
    <frameangvel name="foot_spin" objtype="site" objname="foot_site"/>
  </sensor>

  <keyframe>
    <!-- qpos order: slide_x, slide_z, hip, knee. ctrl order: hip_motor, knee_motor. -->
    <key name="stand" qpos="0 0 ${pose.hipDeg * DEG} ${pose.kneeDeg * DEG}"
         ctrl="${pose.hipDeg * DEG} ${pose.kneeDeg * DEG}"/>
  </keyframe>
</mujoco>`;
}
