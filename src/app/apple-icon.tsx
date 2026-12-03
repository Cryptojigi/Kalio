import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "180px",
          height: "180px",
          backgroundColor: "#090B0C",
          borderRadius: "42px",
          border: "4px solid #182620",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width="144" height="144" viewBox="0 0 32 32" fill="none">
          <path
            d="M22.36 9.64A9 9 0 1 0 24.48 19.08"
            stroke="#10B981"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M16 16L23.2 8.8"
            stroke="#34D399"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="16" cy="16" r="2.2" fill="#34D399" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
