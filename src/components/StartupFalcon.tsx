import './startupFalcon.css';

const royalFalcon = '/assets/royal-startup-falcon.webp';

/** Original approved gold falcon artwork with its background removed.
 * The same bundled image is reused for each independently animated wing.
 */
export function StartupFalcon() {
  return <div className="tc-startup-falcon" aria-hidden="true">
    <div className="tc-startup-falcon-glow"/>
    <div className="tc-startup-falcon-art">
      <div className="tc-falcon-flight">
        <img src={royalFalcon} className="tc-falcon-part tc-falcon-wing tc-falcon-wing-left" alt="" draggable={false}/>
        <img src={royalFalcon} className="tc-falcon-part tc-falcon-wing tc-falcon-wing-right" alt="" draggable={false}/>
        <img src={royalFalcon} className="tc-falcon-part tc-falcon-body" alt="" draggable={false}/>
      </div>
    </div>
  </div>;
}
