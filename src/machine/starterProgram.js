// starterProgram.js — writes the first program for a machine. plan: see makeCircuit.js.
// It has to run on a real Pico too, and a beginner has to be able to read and change it.

const list = (items) => (items.length === 1 ? items[0] : `(${items.join(', ')})`);
const rows = (name, items) => [`${name} = [`, ...items.map(([code, note]) => `    ${code},${note ? `  # ${note}` : ''}`), ']'];

const MOTOR = `class Motor:
    """A motor on a driver with an "enable" pin: a and b choose the way, PWM the speed."""
    def __init__(self, enable, a, b, ahead=1, most=100):
        self.pwm = PWM(Pin(enable))
        self.pwm.freq(500)
        self.a = Pin(a, Pin.OUT)
        self.b = Pin(b, Pin.OUT)
        self.ahead = ahead          # -1: it sits the other way round
        self.most = most            # % of the battery's voltage that this motor can take

    def run(self, percent):
        """100 is full speed ahead, -100 full speed back."""
        percent = max(-100, min(100, percent)) * self.ahead * self.most / 100
        self.a.value(percent > 0)
        self.b.value(percent < 0)
        self.pwm.duty_u16(int(abs(percent) / 100 * 65535))`;

const STRONG = `class StrongMotor:
    """A motor on a driver with two pins: PWM on a is one way, on b the other."""
    def __init__(self, a, b, ahead=1, most=100):
        self.a = PWM(Pin(a))
        self.b = PWM(Pin(b))
        self.a.freq(500)
        self.b.freq(500)
        self.ahead = ahead          # -1: it sits the other way round
        self.most = most            # % of the battery's voltage that this motor can take

    def run(self, percent):
        """100 is full speed ahead, -100 full speed back."""
        percent = max(-100, min(100, percent)) * self.ahead * self.most / 100
        self.a.duty_u16(int(max(0, percent) / 100 * 65535))
        self.b.duty_u16(int(max(0, -percent) / 100 * 65535))`;

const BRUSHLESS = `class Brushless:
    """A brushless motor with its own driver: PWM sets how fast, DIR which way."""
    def __init__(self, pwm, way, ahead=1, most=100):
        self.pwm = PWM(Pin(pwm))
        self.pwm.freq(1000)
        self.way = Pin(way, Pin.OUT)
        self.ahead = ahead          # -1: it sits the other way round
        self.most = most            # in %: more than this is too much voltage for it

    def run(self, percent):
        percent = max(-100, min(100, percent)) * self.ahead
        self.way.value(percent < 0)
        self.pwm.duty_u16(int(abs(percent) * self.most / 100 * 655.35))`;

const SERVO = `class Servo:
    """A servo on a pin. The length of a pulse tells it where to go."""
    def __init__(self, pin, most=90):
        self.pwm = PWM(Pin(pin))
        self.pwm.freq(50)
        self.most = most            # degrees from the middle to its end

    def turn(self, degrees):
        """-90 to 90 for most servos. 0 is the middle."""
        degrees = max(-self.most, min(self.most, degrees))
        self.pwm.duty_ns(int(1_500_000 + degrees * 1_000_000 / self.most))`;

const BOARD_SERVO = `class Servo:
    """A servo on the servo board. The length of a pulse tells it where to go."""
    def __init__(self, output, most=90):
        self.output = output
        self.most = most            # degrees from the middle to its end

    def turn(self, degrees):
        """-90 to 90 for most servos. 0 is the middle."""
        degrees = max(-self.most, min(self.most, degrees))
        board.pulse(self.output, 1500 + degrees * 1000 / self.most)`;

const ROUND = `class RoundServo(Servo):
    """A servo that keeps turning: the pulse sets its speed."""
    def __init__(self, pin, ahead=1):
        super().__init__(pin)
        self.ahead = ahead          # -1: it sits the other way round

    def run(self, percent):
        self.turn(max(-100, min(100, percent)) * 0.45 * self.ahead)`;

const STEPPER = `class Stepper:
    """A stepper motor on a driver: every pulse on "step" is one step."""
    def __init__(self, step, way, steps_per_turn):
        self.step = PWM(Pin(step))
        self.step.freq(100)
        self.step.duty_u16(0)
        self.way = Pin(way, Pin.OUT)
        self.steps_per_turn = steps_per_turn

    def run(self, turns_per_second):
        steps = int(abs(turns_per_second) * self.steps_per_turn)
        self.way.value(turns_per_second < 0)
        if steps >= 10:
            self.step.freq(steps)
        self.step.duty_u16(32768 if steps >= 10 else 0)`;

const COIL = `class Coil:
    """A coil on an H-bridge. More than 0: its poles one way round, less than 0: the other way."""
    def __init__(self, a, b, way=1):
        self.pins = [PWM(Pin(a)), PWM(Pin(b))]
        for pin in self.pins:
            pin.freq(20_000)        # so fast that the current hardly wobbles, and nobody hears it
        self.way = way              # -1: this one has to be the other way round

    def run(self, percent):
        percent = max(-100, min(100, percent)) * self.way
        a = b = 0                   # both low: it is let go
        if percent > 0:
            a, b = 100, 100 - percent
        elif percent < 0:
            a, b = 100 + percent, 100
        for pin, part in zip(self.pins, (a, b)):
            pin.duty_u16(int(part / 100 * 65535))`;

const BOTH = `def one_round():
    """Pull and push: all coils together, and then all of them the other way round."""
    half = 500_000 / SPEED          # millionths of a second
    for way in (1, -1):
        for c in coils:
            c.run(way * POWER)
        time.sleep_us(int(half * ON / 100))
        if ON < 100:
            for c in coils:
                c.run(0)
            time.sleep_us(int(half * (100 - ON) / 100))`;

const CIRCLE = (begin, gains) => `speed = ${begin}                     # it starts slowly, or its magnets can't follow
EDGE = math.cos(math.pi / 2 * ON / 100) - 0.001

def one_round():
    """The poles of the coils run around once. The magnets run after them."""
    global speed
    for step in range(12):
        for c in coils:
            wave = math.cos(2 * math.pi * (WAY * (step + 0.5) / 12 - c.turn))
            c.run(POWER if wave > EDGE else -POWER if wave < -EDGE else 0)
        time.sleep_us(int(1_000_000 / speed / 12))
    speed = min(SPEED, speed + ${gains} / speed)`;

const CRAWL = `def one_round():
    """Crawl: a short hard push, then a long soft one back. The ground only lets go at the hard one."""
    whole = 1_000_000 / SPEED       # millionths of a second
    for c in coils:
        c.run(WAY * POWER)
    time.sleep_us(int(whole * HARD / 100))
    for c in coils:
        c.run(-WAY * POWER * SOFT / 100)
    time.sleep_us(int(whole * (100 - HARD) / 100))`;

const TURNS = `def one_round():
    """Take turns: one coil after the other."""
    turn = 1_000_000 / SPEED / len(coils)   # millionths of a second
    for c in coils:
        c.run(POWER)
        time.sleep_us(int(turn * ON / 100))
        c.run(0)
        if ON < 100:
            time.sleep_us(int(turn * (100 - ON) / 100))`;

const SOUND = `class SoundDistance:
    """Sends a click and waits for its echo."""
    def __init__(self, trig, echo):
        self.trig = Pin(trig, Pin.OUT)
        self.echo = Pin(echo, Pin.IN)

    def cm(self):
        """None: nothing near enough."""
        self.trig.low()
        time.sleep_us(5)
        self.trig.high()
        time.sleep_us(10)
        self.trig.low()
        us = time_pulse_us(self.echo, 1, 12_000)     # up to 2 m
        return us * 0.0343 / 2 if us > 0 else None`;

const isRound = (s) => s.drive.motor.round;

export function starterProgram(plan) {
  const { wheels } = plan;
  const plain = plan.servos.filter((s) => !isRound(s));
  const round = plan.servos.filter(isRound);
  const strong = plan.motors.filter((m) => m.pins.length === 2 && !m.brushless);
  const classic = plan.motors.filter((m) => m.pins.length === 3);
  const around = plan.rhythm?.how === 'circle';
  const wheelOf = (m) => wheels?.list.find((w) => w.drive === m.drive);
  const shared = plan.board || plan.balance || plan.light || plan.angle || plan.screen;
  const measures = plan.knobs.length + plan.forces.length > 0;

  const machine = ['Pin', ...(plan.motors.length || plan.servos.length || plan.steppers.length || plan.windings.length ? ['PWM'] : []), ...(measures ? ['ADC'] : []), ...(shared ? ['I2C'] : []), ...(plan.sound.length ? ['time_pulse_us'] : [])];
  const parts = [[
    '# Made for your machine. Change what you like and press Run.',
    `from machine import ${machine.join(', ')}`,
    ...(plan.board ? ['from pca9685 import PCA9685'] : []),
    ...(plan.balance ? ['from mpu6050 import MPU6050'] : []),
    ...(plan.light ? ['from vl53l4cd import VL53L4CD'] : []),
    ...(plan.screen ? ['from ssd1306 import SSD1306_I2C'] : []),
    'import math, time',
  ].join('\n')];
  if (plan.windings.length) {
    const { speed, share, power, soft, how, back } = plan.rhythm;
    const crawls = how === 'crawl';
    parts.push([`SPEED = ${speed}`.padEnd(14) + (around ? `# rounds of the poles in one second. ${plan.rhythm.waves} of them are one turn` : '# rounds in one second'), ...(crawls ? [`HARD = ${Math.round(share * 100)}`.padEnd(14) + '# % of a round for the hard push', `SOFT = ${Math.round(soft * 100)}`.padEnd(14) + '# % of the hard push, for the way back'] : [`ON = ${Math.round(share * 100)}`.padEnd(14) + '# % of its time that a coil is really on']), `POWER = ${power}`.padEnd(14) + '# % of the voltage: more is stronger, and hotter', ...(around || crawls ? [`WAY = ${back ? -1 : 1}`.padEnd(14) + `# -1: it ${crawls ? 'crawls' : 'turns'} the other way`] : [])].join('\n'));
  }
  if (classic.length) parts.push(MOTOR);
  if (strong.length) parts.push(STRONG);
  if (plan.motors.some((m) => m.brushless)) parts.push(BRUSHLESS);
  if (plan.servos.length) parts.push(plan.board ? BOARD_SERVO : SERVO);
  if (round.length) parts.push(ROUND);
  if (plan.steppers.length) parts.push(STEPPER);
  if (plan.windings.length) parts.push(around ? COIL.replace('way=1):', 'way=1, turn=0):').replace('the other way round\n\n', 'the other way round\n        self.turn = turn            # where in a round it has its turn, 0 to 1\n\n') : COIL);
  if (plan.sound.length) parts.push(SOUND);

  // ---- What is connected where ----
  const setup = [];
  if (shared) setup.push('i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400_000)');
  if (plan.board) setup.push('board = PCA9685(i2c, 0x40)');
  if (plan.balance) setup.push(`balance = MPU6050(i2c)  # ${plan.balance}`);
  if (plan.light) setup.push(`light = VL53L4CD(i2c)  # ${plan.light}`);
  if (plan.screen) setup.push('screen = SSD1306_I2C(128, 64, i2c)');
  const made = (m) => {
    const ahead = wheelOf(m)?.ahead === -1 ? ', ahead=-1' : '';
    if (m.pins) return `${m.brushless ? 'Brushless' : m.pins.length === 2 ? 'StrongMotor' : 'Motor'}(${m.pins.join(', ')}${ahead}${m.most < 100 ? `, most=${m.most}` : ''})`;
    return `RoundServo(${m.pin}${ahead})`;
  };
  const movers = [...plan.motors, ...round];
  const rolling = movers.filter(wheelOf);
  const others = movers.filter((m) => !wheelOf(m));
  const drives = rolling.length >= 2;
  if (drives) {
    for (const [name, sign] of [['left', 1], ['right', -1]]) setup.push(...rows(name, rolling.filter((m) => wheelOf(m).side * sign > 0).map((m) => [made(m), m.name])));
  }
  const extra = drives ? others : movers;
  if (extra.length) setup.push(...rows('motors', extra.map((m) => [made(m), m.name])));
  if (plain.length) setup.push(...rows('servos', plain.map((s) => [`Servo(${s.pin}${(s.drive.motor.range ?? 180) === 180 ? '' : `, most=${s.drive.motor.range / 2}`})`, s.name])));
  if (plan.steppers.length) setup.push(...rows('steppers', plan.steppers.map((s) => [`Stepper(${s.pins.join(', ')}, ${s.steps})`, s.name])));
  if (plan.coils.length) setup.push(...rows('magnets', plan.coils.map((c) => [`Pin(${c.pins[0]}, Pin.OUT)`, c.name])));
  if (plan.windings.length) {
    setup.push(...rows('coils', plan.windings.map((c) => [`Coil(${c.pins.join(', ')}${around ? `, turn=${c.turn}` : c.way < 0 ? ', way=-1' : ''})`, c.name])));
  }
  if (plan.sound.length) setup.push(`eyes = ${plan.sound.length === 1 ? `SoundDistance(${plan.sound[0].pins.join(', ')})  # ${plan.sound[0].name}` : `[${plan.sound.map((s) => `SoundDistance(${s.pins.join(', ')})`).join(', ')}]`}`);
  // Line sensors from left to right
  const across = (p) => (wheels ? p.at.reduce((s, v, i) => s + v * wheels.left[i], 0) : -p.at[1]);
  const lines = [...plan.lines].sort((a, b) => across(b) - across(a));
  if (lines.length) setup.push(`lines = [${lines.map((l) => `Pin(${l.pin}, Pin.IN)`).join(', ')}]  # ${lines.length > 1 ? 'from left to right. ' : ''}1: black below it`);
  if (plan.near.length) setup.push(`near = [${plan.near.map((n) => `Pin(${n.pin}, Pin.IN)`).join(', ')}]  # 0: something is near`);
  if (plan.switches.length) setup.push(`switches = [${plan.switches.map((s) => `Pin(${s.pin}, Pin.IN, Pin.PULL_UP)`).join(', ')}]  # 0: pressed`);
  if (plan.knobs.length) setup.push(`knobs = [${plan.knobs.map((k) => `ADC(${k.pin})`).join(', ')}]`);
  if (plan.forces.length) setup.push(`forces = [${plan.forces.map((f) => `ADC(${f.pin})`).join(', ')}]`);
  if (setup.length) parts.push(setup.join('\n'));

  if (drives) parts.push(`def drive(forward, turn=0):
    """In percent. turn: more than 0 is to the left."""
    for m in left:
        m.run(forward - turn)
    for m in right:
        m.run(forward + turn)`);

  if (plan.windings.length) parts.push(around ? CIRCLE(...[plan.rhythm.start.begin, plan.rhythm.start.gains].map((v) => Number(v.toPrecision(2)))) : { turns: TURNS, crawl: CRAWL }[plan.rhythm.how] ?? BOTH);

  const far = plan.sound.length ? (plan.sound.length === 1 ? 'eyes.cm()' : 'eyes[0].cm()') : plan.light ? 'light.distance()' : null;

  // ---- What it does ----
  const loop = [];
  const before = ['start = time.ticks_ms()'];
  const says = [];
  if (far) loop.push(`cm = ${far}`);
  if (drives) {
    const bumps = [
      ...(far ? ['(cm is not None and cm < 25)'] : []),
      ...(plan.near.length ? ['any(n.value() == 0 for n in near)'] : []),
      ...(plan.switches.length ? ['any(s.value() == 0 for s in switches)'] : []),
    ];
    if (lines.length >= 2) {
      before.push('side = 0');
      const follow = [
        `if ${lines.map((_, i) => `lines[${i}].value()`).join(' or ')}:`,
        `    side = lines[0].value() - lines[${lines.length - 1}].value()`,
        '    drive(40, 35 * side)',
        'else:',
        '    drive(0 if side else 40, 45 * side)   # lost: turn to where it was',
      ];
      loop.push('# Follow the line: turn to the side that still sees it', ...(bumps.length ? [`if ${bumps.join(' or ')}:`, '    drive(0)', `el${follow[0]}`, ...follow.slice(1)] : follow));
    } else if (lines.length === 1) {
      loop.push('# Follow the edge of the line: on black to one side, on white to the other', ...(bumps.length ? [`if ${bumps.join(' or ')}:`, '    drive(0)', 'else:', '    drive(40, 30 if lines[0].value() else -30)'] : ['drive(40, 30 if lines[0].value() else -30)']));
    } else if (bumps.length) {
      before.push('turning_until = 0');
      loop.push('if t < turning_until:', '    drive(0, 60)', `elif ${bumps.length > 1 ? bumps.join(' or ') : bumps[0].replace(/^\((.*)\)$/, '$1')}:`, '    print("Something is in the way")', '    drive(-50)', '    time.sleep(0.4)', '    turning_until = t + 1.0', 'else:', '    drive(60)');
    } else {
      before.push('plan = [(60, 0), (0, 0), (0, 50), (0, 0), (-60, 0), (0, 0)]  # (forward, turn): 1.5 s each');
      loop.push('drive(*plan[int(t / 1.5) % len(plan)])');
    }
  }
  if (extra.length) loop.push('# Each motor: ahead, stop, back, stop', 'for m in motors:', '    m.run((70, 0, -70, 0)[int(t / 1.5) % 4])');
  if (plain.length) {
    if (plan.knobs.length) loop.push('# The servos follow the knobs', 'for n, servo in enumerate(servos):', '    part = knobs[n % len(knobs)].read_u16() / 65535   # 0 to 1', '    servo.turn(part * 160 - 80)');
    else loop.push('# Slowly to and fro, one after the other', 'for n, servo in enumerate(servos):', '    servo.turn(30 * math.sin(t - n))');
  }
  if (plan.steppers.length) loop.push('# One way, stop, the other way, stop', 'for s in steppers:', `    s.run((${list(plan.steppers.some((s) => s.steps > 1000) ? ['0.1', '0', '-0.1', '0'] : ['0.5', '0', '-0.5', '0']).slice(1, -1)})[int(t) % 4])`);
  if (plan.coils.length) loop.push('for m in magnets:', '    m.value(t % 2 < 0.3)   # pull for 0.3 s, every 2 s');
  if (plan.screen) loop.push('screen.fill(0)', far ? 'screen.text("free" if cm is None else "%.0f cm" % cm, 0, 0)' : 'screen.text("%.1f s" % t, 0, 0)', 'screen.show()');

  if (far) says.push('"cm:", None if cm is None else round(cm)');
  if (plan.balance) says.push('"leans:", round(math.degrees(math.atan2(-balance.acceleration()[0], balance.acceleration()[2])))');
  if (plan.angle) says.push('"angle:", round(int.from_bytes(i2c.readfrom_mem(0x36, 0x0C, 2), "big") * 360 / 4096)');
  if (lines.length) says.push('"line:", [p.value() for p in lines]');
  if (plan.near.length) says.push('"near:", [1 - n.value() for n in near]');
  if (plan.switches.length) says.push('"pressed:", [1 - s.value() for s in switches]');
  if (plan.knobs.length && !plain.length) says.push('"knobs:", [round(k.read_u16() / 65535, 2) for k in knobs]');
  if (plan.forces.length) says.push('"force:", [round(f.read_u16() / 65535, 2) for f in forces]');
  if (says.length) {
    before.push('next_print = 0');
    loop.push('if t > next_print:', `    print(${says.join(', ')})`, '    next_print = t + 1');
  }
  if (plan.windings.length) {
    if (!loop.length) { parts.push('while True:\n    one_round()'); return `${parts.join('\n\n')}\n`; }
    loop.push('one_round()');
  }
  if (!loop.length) loop.push('print("Hello")', 'time.sleep(1)');
  parts.push([...before, 'while True:', '    t = time.ticks_diff(time.ticks_ms(), start) / 1000   # seconds since the start', ...loop.filter(Boolean).map((l) => `    ${l}`), ...(plan.windings.length ? [] : ['    time.sleep(0.02)'])].join('\n'));
  return `${parts.join('\n\n')}\n`;
}
