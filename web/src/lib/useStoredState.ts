import { type Dispatch, type SetStateAction, useLayoutEffect, useState } from "react";

export function useStoredState<T>(serverValue: T, read: () => T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState(serverValue);
  useLayoutEffect(() => {
    setValue(read());
  }, []);
  return [value, setValue];
}
