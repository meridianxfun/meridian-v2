import { useState } from "react";
import { useInkName } from "../hooks/useInkName";

interface InkAddressProps {
  address?: string | null;
  prefixLen?: number;
  suffixLen?: number;
  showAvatar?: boolean;
  avatarSize?: number;
  className?: string;
}

export function InkAddress({
  address,
  prefixLen = 6,
  suffixLen = 4,
  showAvatar = false,
  avatarSize = 18,
  className,
}: InkAddressProps) {
  const { name, avatar, label } = useInkName(address, prefixLen, suffixLen);
  const [imgFailed, setImgFailed] = useState(false);

  if (!address) return null;

  return (
    <span
      title={name ? `${name} (${address})` : address}
      className={className ? `inline-flex items-center gap-1.5 ${className}` : "inline-flex items-center gap-1.5"}
    >
      {showAvatar && avatar && !imgFailed && (
        <img
          src={avatar}
          alt={name ?? address}
          width={avatarSize}
          height={avatarSize}
          onError={() => setImgFailed(true)}
          className="rounded-full object-cover shrink-0 border border-black/10 dark:border-white/15"
          style={{ width: avatarSize, height: avatarSize }}
        />
      )}
      <span>{label}</span>
    </span>
  );
}
