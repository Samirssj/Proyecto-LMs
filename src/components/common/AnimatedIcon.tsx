import React from 'react';

export type AnimatedIconName =
  | 'acceso'
  | 'alerta'
  | 'error'
  | 'exito-curso'
  | 'exito-subida-archivo'
  | 'fallo';

interface AnimatedIconProps {
  name: AnimatedIconName;
  className?: string;
  size?: number | string;
  alt?: string;
}

const ICON_LABELS: Record<AnimatedIconName, string> = {
  acceso: 'Acceso seguro',
  alerta: 'Advertencia',
  error: 'Error',
  'exito-curso': 'Curso completado con éxito',
  'exito-subida-archivo': 'Archivo subido con éxito',
  fallo: 'Fallo o interrupción',
};

export const AnimatedIcon: React.FC<AnimatedIconProps> = ({
  name,
  className = 'w-6 h-6',
  size,
  alt,
}) => {
  const iconSrc = `/animated_icons/${name}.svg`;
  const accessibleAlt = alt || ICON_LABELS[name];

  return (
    <img
      src={iconSrc}
      alt={accessibleAlt}
      width={size}
      height={size}
      className={`inline-block select-none pointer-events-none object-contain ${className}`}
      loading="eager"
      decoding="async"
    />
  );
};

