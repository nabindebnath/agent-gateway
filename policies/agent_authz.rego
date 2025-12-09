package agent.authz

default allow = false

allow {
    # 1. RBAC Check
    data.agent.authz.allow_actor[input.actor.id][input.plan.env]
    
    # 2. Plan Integrity Check
    data.agent.authz.plan_is_registered[input.plan.planHash]
    
    # 3. Safety Check
    not endswith(input.plan.planPath, "-destroy.plan")

    # 4. Change Window Check (Mon-Fri, 09:00-17:00 UTC)
    in_change_window
}

# Helper: Robust Time Window Check
in_change_window = true {
    # 1. Parse the input time string into nanoseconds (ns)
    ns := time.parse_rfc3339_ns(input.time)

    # 2. Extract Weekday
    day := time.weekday([ns, "Local"])
    # Check if the day is a weekday (Monday to Friday)
    is_weekday(day)

    # 3. Extract Hour (0-23)
    clock := time.clock([ns, "America/New_York"])
    hour := clock[0]
    hour >= 9
    hour < 17
}
# Helper rule to define what a weekday is
is_weekday(day) {
    weekdays := {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday"}
    weekdays[day]
}