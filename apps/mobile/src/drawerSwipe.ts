import { useRef } from "react";
import type { GestureResponderEvent } from "react-native";

export function useDrawerSwipe(
  onSwipe: () => void,
  direction: "left" | "right",
  enabled = true,
) {
  const start = useRef<GestureResponderEvent["nativeEvent"] | undefined>(
    undefined,
  );
  function cancel() {
    start.current = undefined;
  }

  // Observe touches without claiming the responder from the scroll view.
  return {
    onTouchStart({ nativeEvent }: GestureResponderEvent) {
      start.current =
        enabled && nativeEvent.touches.length === 1
          ? nativeEvent.touches[0]
          : undefined;
    },
    onTouchMove({ nativeEvent }: GestureResponderEvent) {
      const origin = start.current;
      const touch = nativeEvent.touches[0];
      if (!origin) return;
      if (
        nativeEvent.touches.length !== 1 ||
        !touch ||
        touch.identifier !== origin.identifier
      ) {
        cancel();
        return;
      }
      const vertical = Math.abs(touch.pageY - origin.pageY);
      if (vertical >= 20 && vertical > Math.abs(touch.pageX - origin.pageX))
        cancel();
    },
    onTouchEnd({ nativeEvent }: GestureResponderEvent) {
      const origin = start.current;
      cancel();
      if (!enabled || !origin || nativeEvent.touches.length) return;
      const touch = nativeEvent.changedTouches.find(
        ({ identifier }) => identifier === origin.identifier,
      );
      if (!touch) return;
      const horizontal =
        (touch.pageX - origin.pageX) * (direction === "left" ? -1 : 1);
      const vertical = Math.abs(touch.pageY - origin.pageY);
      if (horizontal >= 48 && horizontal >= vertical * 1.5) onSwipe();
    },
    onTouchCancel: cancel,
  };
}
