/**
 * Motion effects for React Native, ported from our own web UI kit (~/dev/ui-kit/web/src/effects):
 * ScrollReveal -> Reveal, RollingNumber, Starfield, GlowBorder and Tilt.
 * All of them stay still when the phone's Reduce Motion setting is on.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { colors } from "./theme";

const native = Platform.OS !== "web";

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", setReduce);
    return () => sub?.remove?.();
  }, []);
  return reduce;
}

/** Content rises and fades in, one item after another by `index`. */
export function Reveal({ children, index = 0, style }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, {
      toValue: 1,
      duration: 420,
      delay: Math.min(index, 8) * 70,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: native,
    }).start();
  }, [t, index]);
  if (reduce) return <View style={style}>{children}</View>;
  return (
    <Animated.View
      style={[
        style,
        { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function Digit({ d, height, style }: { d: number; height: number; style?: StyleProp<TextStyle> }) {
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(y, { toValue: -d * height, stiffness: 120, damping: 18, mass: 1, useNativeDriver: native }).start();
  }, [d, height, y]);
  return (
    <View style={{ height, overflow: "hidden" }}>
      <Animated.View style={{ transform: [{ translateY: y }] }}>
        {Array.from({ length: 10 }, (_, i) => (
          <Text key={i} style={[style, { height, lineHeight: height }]}>
            {i}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

/** Digits roll like an odometer when `value` changes. */
export function RollingNumber({ value, style, height = 28 }: { value: number; style?: StyleProp<TextStyle>; height?: number }) {
  const text = String(Math.max(0, Math.round(value)));
  return (
    <View style={{ flexDirection: "row" }} accessible accessibilityLabel={text}>
      {[...text].map((ch, i) => (
        <Digit key={text.length - i} d={Number(ch)} height={height} style={style} />
      ))}
    </View>
  );
}

// Fixed star positions, so the sky looks the same on every screen.
const STARS = Array.from({ length: 26 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1;
  return { x: r(1) * 100, y: r(2) * 100, size: 1.5 + r(3) * 2.5, delay: r(4) * 2400, gold: r(5) > 0.75 };
});

function Star({ s, reduce }: { s: (typeof STARS)[number]; reduce: boolean }) {
  const o = useRef(new Animated.Value(0.25)).current;
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(s.delay),
        Animated.timing(o, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(o, { toValue: 0.25, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [o, reduce, s.delay]);
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: `${s.x}%`,
        top: `${s.y}%`,
        width: s.size,
        height: s.size,
        borderRadius: s.size,
        backgroundColor: s.gold ? colors.amber : "#FFFFFF",
        opacity: o,
      }}
    />
  );
}

/** Softly twinkling stars behind the navy banner. */
export function Starfield() {
  const reduce = useReduceMotion();
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
      {STARS.map((s, i) => (
        <Star key={i} s={s} reduce={reduce} />
      ))}
    </View>
  );
}

/** A border that breathes in amber, for things that need attention. */
export function GlowBorder({ children, radius = 22, style }: { children: ReactNode; radius?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const g = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(g, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
        Animated.timing(g, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [g, reduce]);
  return (
    <Animated.View
      style={[
        {
          borderRadius: radius + 3,
          padding: 3,
          backgroundColor: g.interpolate({ inputRange: [0, 1], outputRange: ["rgba(246,183,60,0.25)", "rgba(246,183,60,0.85)"] }),
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** A card that tips toward your finger in 3D while pressed, then springs back. */
export function Tilt({
  children,
  onPress,
  style,
  max = 10,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  max?: number;
  accessibilityLabel?: string;
}) {
  const reduce = useReduceMotion();
  const rx = useRef(new Animated.Value(0)).current;
  const ry = useRef(new Animated.Value(0)).current;
  const sc = useRef(new Animated.Value(1)).current;
  const size = useRef({ w: 1, h: 1 });

  function press(e: GestureResponderEvent) {
    if (reduce) return;
    const { locationX, locationY } = e.nativeEvent;
    const px = locationX / size.current.w - 0.5;
    const py = locationY / size.current.h - 0.5;
    Animated.parallel([
      Animated.spring(ry, { toValue: px * max * 2, useNativeDriver: native, speed: 30 }),
      Animated.spring(rx, { toValue: -py * max * 2, useNativeDriver: native, speed: 30 }),
      Animated.spring(sc, { toValue: 0.97, useNativeDriver: native, speed: 30 }),
    ]).start();
  }
  function release() {
    Animated.parallel([
      Animated.spring(rx, { toValue: 0, useNativeDriver: native, friction: 5 }),
      Animated.spring(ry, { toValue: 0, useNativeDriver: native, friction: 5 }),
      Animated.spring(sc, { toValue: 1, useNativeDriver: native, friction: 5 }),
    ]).start();
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={press}
      onPressOut={release}
      onPress={onPress}
      onLayout={(e: LayoutChangeEvent) => {
        size.current = { w: e.nativeEvent.layout.width || 1, h: e.nativeEvent.layout.height || 1 };
      }}
      style={style}
    >
      <Animated.View
        style={{
          flexGrow: 1,
          transform: [
            { perspective: 700 },
            { rotateX: rx.interpolate({ inputRange: [-90, 90], outputRange: ["-90deg", "90deg"] }) },
            { rotateY: ry.interpolate({ inputRange: [-90, 90], outputRange: ["-90deg", "90deg"] }) },
            { scale: sc },
          ],
        }}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
