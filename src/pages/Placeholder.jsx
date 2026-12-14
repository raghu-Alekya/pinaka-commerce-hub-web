export default function Placeholder({title})
{
 return <div className="page-content">
            <div className="page-header"><div>
              <h1>{title}</h1>
              <p>This section is ready for the existing application functionality.</p>
         </div>
     </div>
<div className="dashboard-card" style={{padding:"40px",textAlign:"center"}}>
    <i className="bi bi-grid" style={{fontSize:32}}/>
    <h3>{title}</h3>
    <p>Navigation is wired through React Router and this route can be connected to the corresponding backend/API when available.</p>
    </div>
</div>}
