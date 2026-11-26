const base = import.meta.env.BASE_URL;

function set(name: string) {
  return [640, 960, 1280].map((width) => `${base}photos/${name}-${width}.webp ${width}w`).join(", ");
}

const shots = [
  {
    name: "bus",
    label: "Bus 5 KGHS",
    alt: "An Aayalolo bus on a street in Accra",
    eager: true,
  },
  {
    name: "train",
    label: "Train 8 KGHS",
    alt: "A Ghana Railway coach at Accra station",
    eager: false,
  },
  {
    name: "taxi",
    label: "Taxi metered",
    alt: "A yellow-corner taxi in Ghana",
    eager: false,
  },
] as const;

export function TransitCollage() {
  return (
    <figure className="hero-collage">
      {shots.map((shot) => (
        <div className={`hero-shot hero-shot-${shot.name}`} key={shot.name}>
          <img
            src={`${base}photos/${shot.name}-960.webp`}
            srcSet={set(shot.name)}
            sizes={shot.name === "bus" ? "(min-width: 1024px) 36vw, 100vw" : "(min-width: 1024px) 22vw, 50vw"}
            width={shot.name === "taxi" ? 1280 : 1280}
            height={shot.name === "taxi" ? 960 : 720}
            alt={shot.alt}
            decoding="async"
            {...(shot.eager ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
          />
          <p className="hero-label">{shot.label}</p>
        </div>
      ))}
    </figure>
  );
}
