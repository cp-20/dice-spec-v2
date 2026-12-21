import { firebaseTestEnv } from './firebaseConfig';

Object.assign(process.env, firebaseTestEnv());
