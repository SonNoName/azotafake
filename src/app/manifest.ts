import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Azuta — THk10 THPT Chuyên Nguyễn Đình Chiểu",
    short_name: "Azuta",
    description: "Nền tảng giao bài tập và thi trực tuyến THk10 THPT Chuyên Nguyễn Đình Chiểu",
    start_url: "/",
    display: "standalone",
    background_color: "#0b1120",
    theme_color: "#2563eb",
    icons: [
      {
        src: "/icon.png",
        sizes: "256x256",
        type: "image/png",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
