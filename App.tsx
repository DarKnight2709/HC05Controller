import React, { useState, useEffect } from 'react';
import { Device } from 'react-native-ble-plx';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  SafeAreaView,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import { BleManager, State } from 'react-native-ble-plx';
import { Buffer } from 'buffer';

const manager = new BleManager();
const SERVICE_UUID = '0000ffe0-0000-1000-8000-00805f9b34fb';
const CHAR_UUID = '0000ffe1-0000-1000-8000-00805f9b34fb';
type ModeKey = 'A' | 'T' | 'C' | 'M';

type DPadProps = {
  cmd: string;
  label: string;
};
const MODES: Record<ModeKey, { label: string; color: string }> = {
  A: { label: 'Tránh\nvật cản', color: '#534AB7' },
  T: { label: 'Dò\nline', color: '#0F6E56' },
  C: { label: 'Kết\nhợp', color: '#993C1D' },
  M: { label: 'Thủ\ncông', color: '#185FA5' },
};

export default function App() {
  const [device, setDevice] = useState<Device | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('Chưa kết nối');
  const [mode, setMode] = useState('M');
  const [pressing, setPressing] = useState('');

  useEffect(() => {
    requestPermissions();
    return () => {
      manager.destroy();
    };
  }, []);

  const requestPermissions = async () => {
    if (Platform.OS !== 'android') return;
    await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    ]);
  };

  const connect = async () => {
    setLoading(true);
    setStatus('Đang quét...');

    let scanSub: any = null;

    try {
      // 1. Check Bluetooth state
      await new Promise<void>((resolve, reject) => {
        const sub = manager.onStateChange(state => {
          if (state === State.PoweredOn) {
            sub.remove();
            resolve();
          }
          if (state === State.PoweredOff) {
            sub.remove();
            reject(new Error('Bluetooth đang tắt'));
          }
        }, true);
      });

      // 2. Scan devices
      const device = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(() => {
          manager.stopDeviceScan();
          reject(new Error('Không tìm thấy thiết bị'));
        }, 8000);

        manager.startDeviceScan(null, null, (error, dev) => {
          if (error) {
            clearTimeout(timeout);
            manager.stopDeviceScan();
            reject(error);
            return;
          }

          if (dev && (dev.name === 'HC-05' || dev.name === 'MLT-BT05')) {
            clearTimeout(timeout);
            manager.stopDeviceScan();
            resolve(dev);
          }
        });
      });

      // 3. Connect
      setStatus('Đang kết nối...');

      const conn = await device.connect();
      await conn.discoverAllServicesAndCharacteristics();

      setDevice(conn);
      setStatus('Đã kết nối: ' + conn.name);

      conn.onDisconnected(() => {
        setDevice(null);
        setMode('M');
        setStatus('Mất kết nối');
      });
    } catch (e: any) {
      setStatus('Kết nối thất bại');
      Alert.alert('Lỗi', e.message);
    } finally {
      manager.stopDeviceScan();
      setLoading(false);
    }
  };

  const send = async (cmd: any) => {
    if (!device) return;
    try {
      const encoded = Buffer.from(cmd + '\n').toString('base64');
      await device.writeCharacteristicWithResponseForService(
        SERVICE_UUID,
        CHAR_UUID,
        encoded,
      );
    } catch (e) {
      try {
        const encoded = Buffer.from(cmd + '\n').toString('base64');
        await device.writeCharacteristicWithoutResponseForService(
          SERVICE_UUID,
          CHAR_UUID,
          encoded,
        );
      } catch (e2: any) {
        console.warn(e2.message);
      }
    }
  };

  const switchMode = async (m: ModeKey) => {
    await send(m);
    setMode(m);
    await send('S');
    setStatus('Chế độ: ' + MODES[m].label.replace('\n', ' '));
  };

  const pressIn = async (cmd: any) => {
    setPressing(cmd);
    await send(cmd);
  };

  const pressOut = async () => {
    setPressing('');
    await send('S');
    await send('S');
  };

  const disconnect = async () => {
    if (device) {
      await device.cancelConnection();
      setDevice(null);
      setMode('M');
      setStatus('Đã ngắt kết nối');
    }
  };

  const DPad = ({ cmd, label }: DPadProps) => (
    <TouchableOpacity
      style={[s.dpad, pressing === cmd && s.dpadActive]}
      onPressIn={() => pressIn(cmd)}
      onPressOut={pressOut}
      delayPressIn={0}
      delayPressOut={0}
      activeOpacity={0.7}
    >
      <Text style={s.dpadArrow}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={s.root}>
      <Text style={s.title}>Robot Controller</Text>
      <View style={s.statusBox}>
        <Text style={s.statusText}>{status}</Text>
      </View>

      {loading && (
        <ActivityIndicator
          size="large"
          color="#378ADD"
          style={{ marginVertical: 12 }}
        />
      )}

      {!device ? (
        <View style={s.center}>
          <TouchableOpacity
            style={s.connectBtn}
            onPress={connect}
            disabled={loading}
          >
            <Text style={s.connectText}>
              {loading ? 'Đang tìm...' : 'Kết nối Bluetooth'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {/* CHỌN CHẾ ĐỘ */}
          <Text style={s.sectionLabel}>Chế độ</Text>
          <View style={s.modeRow}>
            {(
              Object.entries(MODES) as [ModeKey, (typeof MODES)[ModeKey]][]
            ).map(([key, val]) => (
              <TouchableOpacity
                key={key}
                style={[
                  s.modeBtn,
                  mode === key
                    ? { backgroundColor: val.color }
                    : { backgroundColor: '#eee' },
                ]}
                onPress={() => switchMode(key)}
              >
                <Text
                  style={[
                    s.modeBtnText,
                    { color: mode === key ? '#fff' : '#555' },
                  ]}
                >
                  {val.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* D-PAD (chỉ hiện khi mode M) */}
          {mode === 'M' && (
            <View style={s.dpadPanel}>
              <Text style={s.sectionLabel}>Điều khiển</Text>
              <View style={s.dpadRow}>
                <DPad cmd="F" label="▲" />
              </View>
              <View style={s.dpadRow}>
                <DPad cmd="L" label="◀" />
                <TouchableOpacity
                  style={[s.dpad, s.dpadStop]}
                  onPress={() => send('S')}
                >
                  <Text style={[s.dpadArrow, { color: '#D85A30' }]}>■</Text>
                </TouchableOpacity>
                <DPad cmd="R" label="▶" />
              </View>
              <View style={s.dpadRow}>
                <DPad cmd="B" label="▼" />
              </View>
            </View>
          )}

          {/* THÔNG BÁO CHẾ ĐỘ TỰ ĐỘNG */}
          {mode !== 'M' && (
            <View style={s.autoPanel}>
              <Text style={s.autoText}>
                {mode === 'A' && 'Robot đang tự động tránh vật cản'}
                {mode === 'T' && 'Robot đang dò theo đường line'}
                {mode === 'C' && 'Robot vừa dò line vừa tránh vật cản'}
              </Text>
              <TouchableOpacity
                style={s.stopBtn}
                onPress={() => switchMode('M')}
              >
                <Text style={s.stopBtnText}>Dừng lại</Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity style={s.discBtn} onPress={disconnect}>
            <Text style={s.discText}>Ngắt kết nối</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const DPAD = 85;
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff', padding: 20 },
  title: { fontSize: 22, fontWeight: '500', marginBottom: 12 },
  statusBox: {
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    padding: 10,
    marginBottom: 16,
  },
  statusText: { fontSize: 13, color: '#555' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  connectBtn: {
    padding: 20,
    backgroundColor: '#378ADD',
    borderRadius: 12,
    width: 220,
    alignItems: 'center',
  },
  connectText: { color: '#fff', fontSize: 16, fontWeight: '500' },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#888',
    marginBottom: 8,
  },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  modeBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 18,
  },
  dpadPanel: { alignItems: 'center' },
  dpadRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
    justifyContent: 'center',
  },
  dpad: {
    width: DPAD,
    height: DPAD,
    borderRadius: 14,
    backgroundColor: '#378ADD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dpadActive: { backgroundColor: '#185FA5' },
  dpadStop: {
    backgroundColor: '#f5f5f5',
    borderWidth: 0.5,
    borderColor: '#ddd',
  },
  dpadArrow: { fontSize: 26, color: '#fff' },
  autoPanel: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  autoText: {
    fontSize: 15,
    color: '#555',
    textAlign: 'center',
    marginBottom: 20,
  },
  stopBtn: {
    padding: 14,
    backgroundColor: '#D85A30',
    borderRadius: 10,
    width: 200,
    alignItems: 'center',
  },
  stopBtnText: { color: '#fff', fontSize: 14, fontWeight: '500' },
  discBtn: {
    padding: 12,
    borderWidth: 0.5,
    borderColor: '#ccc',
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 'auto',
  },
  discText: { fontSize: 14, color: '#888' },
});
