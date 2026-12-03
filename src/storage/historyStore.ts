import AsyncStorage from '@react-native-async-storage/async-storage';
import { HistoryStore } from './history';

/** The phone's list of sets it recorded, for the history screens. Uploading is the outbox's job. */
export const historyStore = new HistoryStore(AsyncStorage);
