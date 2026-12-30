// all.js — the machines to start from, easiest first.

import { ARM } from './arm.js';
import { BALANCER } from './balancer.js';
import { LINER, ROVER } from './cars.js';
import { LIFT } from './lift.js';
import { WALKER } from './walker.js';

export const DESIGNS = [LIFT, ARM, ROVER, LINER, WALKER, BALANCER];
