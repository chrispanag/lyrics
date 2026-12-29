function viewport(value: string, name: string, width: number, height: number, type: string) {
  return {
    parameters: {
      viewport: {
        options: {
          [value]: { name, styles: { width: `${width}px`, height: `${height}px` }, type },
        },
      },
    },
    globals: { viewport: { value, isRotated: false } },
  };
}

const phone = viewport("phone", "Phone", 390, 844, "mobile");
export const phoneParameters = phone.parameters;
export const phoneGlobals = phone.globals;

export function deskViewport(width: number, height: number) {
  return viewport("desk", "Desk", width, height, "desktop");
}
