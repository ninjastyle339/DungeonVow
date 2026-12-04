# Multiplayer Lobby

## Project Description

Develop a browser-based multiplayer 3D virtual environment using three js where users can explore a shared world, interact with other players and communicate through chat.
A major focus of the project will be performance engineering: measuring server resource consumption, network throughput and latency, identifying bottlenecks, and optimizing the application to support an increasing number of concurrent users

## Key Features

1. Create an interactive 3d lobby using three js
2. Allow 20+ concurrent users to connect and see each other move in real time
3. Implement global messaging so players can communicate with each other
4. Allow a guest version and user has to sign up for their own unique username

## Additional Features

1. Support 100+ concurrent users
2. Implement performance optimization techniques such as spatial partitioning so users only receive updates on nearby players
3. Network optimization
4. Advanced chat: Include proximity based chatting so users can communicate within a certain distance along with a separate global chat. (Chat appears above users head)
5. Load testing: Develop a simulated client system to generate hundreds of concurrent connections and evaluate server performance under different workloads
   >

## Tech Stack

1. TypeScript / React for frontend application and user interface
2. ThreeJs
3. NodeJs
4. ExpressJs
5. PostgreSQL
6. Redis (maybe)
7. Docker for deployment
8. DigitalOcean for hosting and infrastructure
9. Grafana for performance monitoring and visualization
10. Prometheus
11. Flamegraph (0x)

## Challenges

> Provide a description of the top 5 technical challenges. Understand that a challenge is something new that you have to learn or figure out. Anything we have already covered in class cannot be considered as a challenge. Making the application work and deploying it is not a challenge but a project requirement.

1. Multiplayer Sychronization: Designing a system that efficiently synchronizes player movement and world state across multiple connected clients.
2. Performance Benchmarking and Load Testing: Developing a simulated client system capable of generating hundreds of concurrent connections and realistic player activity. Investigating how server throughput, CPU utilization, memory consumption and network bandwidth change as the number of connected users increases
3. Optimization: Implementing different optimization techniques requires vast knowledge about certain data structures such as quadtrees, hashing, networking, and 3d rendering optimizations
4. Syntax: Actually learning the syntax required for every tool not just the idea or design behind it but actually implementing it. Such as learning typescript, threejs, docker, grafana, etc...
5. Using git and communicating efficiently between partners

## One more thing?

> Any additional comment you want to share with the course staff
